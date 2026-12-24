import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { buildFalVideoQueueBody, estimateXiAVVideoCostUsd, XIAV_VIDEO_CONFIG } from "@/lib/marketing/video-config";

export const runtime = "nodejs";
export const maxDuration = 30;

const FAL_QUEUE_URL = "https://queue.fal.run/" + XIAV_VIDEO_CONFIG.endpoint;
const MAX_BODY_BYTES = 8_192;
const JOB_LIFETIME_SECONDS = 60 * 60;

type VideoJob = {
  userId: string;
  workspaceId: string;
  requestId: string;
  expiresAt: number;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function signJob(job: VideoJob, secret: string) {
  const payload = Buffer.from(JSON.stringify(job)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

function verifyJob(token: string, secret: string): VideoJob | null {
  if (!token || token.length > 2_048) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expected = createHmac("sha256", secret).update(payload).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

  try {
    const job = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as VideoJob;
    if (
      typeof job.userId !== "string" ||
      typeof job.workspaceId !== "string" ||
      typeof job.requestId !== "string" ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(job.requestId) ||
      typeof job.expiresAt !== "number" ||
      job.expiresAt < Math.floor(Date.now() / 1000)
    ) return null;
    return job;
  } catch {
    return null;
  }
}

async function getSignedInUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  return { supabase, userId };
}

async function checkWorkspaceAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  userId: string,
) {
  const [membership, workspace] = await Promise.all([
    supabase.from("organization_members")
      .select("role")
      .eq("organization_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("organizations")
      .select("id")
      .eq("id", workspaceId)
      .eq("is_archived", false)
      .maybeSingle(),
  ]);

  const role = membership.data?.role;
  const allowed = role === "owner" || role === "admin" || role === "manager";
  return !membership.error && !workspace.error && Boolean(workspace.data && allowed);
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return jsonError("XiAV is not connected to its business database.", 503);

  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return jsonError("This request could not be verified. Refresh XiAV and try again.", 403);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError("The video request is too large.", 413);
  }

  let body: {
    workspaceId?: unknown;
    productId?: unknown;
    creativeDirection?: unknown;
    confirmPaidGeneration?: unknown;
    durationSeconds?: unknown;
  };
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return jsonError("The video request is too large.", 413);
    body = JSON.parse(rawBody);
  } catch {
    return jsonError("Send a valid video-generation request.", 400);
  }

  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
  const productId = typeof body.productId === "string" ? body.productId.trim() : "";
  const creativeDirection = typeof body.creativeDirection === "string"
    ? body.creativeDirection.trim().slice(0, 500)
    : "";
  const durationSeconds = typeof body.durationSeconds === "number"
    ? body.durationSeconds
    : Number.NaN;
  if (!Number.isInteger(durationSeconds) || durationSeconds < XIAV_VIDEO_CONFIG.minDurationSeconds || durationSeconds > XIAV_VIDEO_CONFIG.maxDurationSeconds) {
    return jsonError("Choose a video duration between 3 and 45 seconds.", 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
    return jsonError("Choose a valid business workspace.", 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) {
    return jsonError("Choose a valid product for the video.", 400);
  }
  if (body.confirmPaidGeneration !== true) {
    return jsonError("Confirm that you understand video generation uses paid AI credits.", 400);
  }

  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) {
    return jsonError(
      "Video generation is not connected yet. Add FAL_KEY as a server-side environment variable in the XiAV Vercel project, then redeploy. Do not put the key in a browser or in this chat.",
      503,
    );
  }

  const { supabase, userId } = await getSignedInUser();
  if (!userId) return jsonError("Your XiAV session has expired. Sign in again.", 401);

  const canUseWorkspace = await checkWorkspaceAccess(supabase, workspaceId, userId);
  if (!canUseWorkspace) {
    return jsonError("Only a workspace owner, admin or manager can spend credits to generate a video.", 403);
  }

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id,name,sku,image_path")
    .eq("id", productId)
    .eq("organization_id", workspaceId)
    .eq("is_active", true)
    .maybeSingle();

  if (productError || !product) return jsonError("That active product could not be found in this workspace.", 404);
  const imagePath = typeof product.image_path === "string" ? product.image_path : "";
  const pathParts = imagePath.split("/");
  if (
    pathParts.length !== 2 ||
    pathParts[0] !== workspaceId ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(pathParts[1])
  ) {
    return jsonError("This product has no valid owner-uploaded photo. Add its real photo in Inventory first.", 400);
  }

  const { data: imageData } = supabase.storage.from("product-images").getPublicUrl(imagePath);
  const imageUrl = imageData.publicUrl;
  if (!imageUrl.startsWith("https://")) return jsonError("The product photo could not be prepared for video generation.", 500);

  const productLabel = String(product.name ?? "the selected product").slice(0, 100);
  const prompt = [
    "Create a polished, photorealistic product video lasting exactly " + durationSeconds + " seconds using the supplied product image @image_1 as the visual reference.",
    "Product: " + productLabel + ".",
    "Keep the real product faithful to its original shape, packaging, material, colours, label, markings, proportions and visible details.",
    "Use subtle cinematic camera movement, gentle natural lighting and a clean realistic setting. The product remains the clear subject.",
    "Do not invent product features, extra packaging, prices, discounts, text, logos, people, testimonials or claims. Do not add captions or watermarks.",
    creativeDirection ? "Creative direction from the business owner: " + creativeDirection : "",
  ].filter(Boolean).join(" ");

  let providerResponse: Response;
  try {
    providerResponse = await fetch(FAL_QUEUE_URL, {
      method: "POST",
      headers: {
        Authorization: "Key " + falKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildFalVideoQueueBody({
        imageUrl,
        prompt,
        durationSeconds,
      })),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    return jsonError("The video service could not be reached. No post was published.", 502);
  }

  const providerBody = await providerResponse.json().catch(() => null) as
    | { request_id?: unknown }
    | null;
  if (!providerResponse.ok || typeof providerBody?.request_id !== "string") {
    return jsonError("The video service did not accept this request. Check its account credits and try again.", 502);
  }

  const jobToken = signJob({
    userId,
    workspaceId,
    requestId: providerBody.request_id,
    expiresAt: Math.floor(Date.now() / 1000) + JOB_LIFETIME_SECONDS,
  }, falKey);

  return NextResponse.json(
    {
      ok: true,
      jobToken,
      productName: productLabel,
      durationSeconds,
      resolution: "1080p",
      estimatedCostUsd: estimateXiAVVideoCostUsd(durationSeconds),
      audioIncluded: XIAV_VIDEO_CONFIG.audioIncluded,
      message: "Your " + durationSeconds + "-second 1080p video is in production. XiAV will show the preview here when it is ready.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return jsonError("XiAV is not connected to its business database.", 503);

  const token = request.nextUrl.searchParams.get("job") ?? "";
  if (!token) {
    const { userId } = await getSignedInUser();
    if (!userId) return jsonError("Your XiAV session has expired. Sign in again.", 401);
    return NextResponse.json(
      {
        ok: true,
        connected: Boolean(process.env.FAL_KEY?.trim()),
        minDurationSeconds: XIAV_VIDEO_CONFIG.minDurationSeconds,
        maxDurationSeconds: XIAV_VIDEO_CONFIG.maxDurationSeconds,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) return jsonError("The video-generation service is not connected.", 503);

  const job = verifyJob(token, falKey);
  if (!job) return jsonError("This video job has expired. Start a new preview.", 400);

  const { supabase, userId } = await getSignedInUser();
  if (!userId || userId !== job.userId) return jsonError("Sign in with the account that started this video.", 401);
  const hasAccess = await checkWorkspaceAccess(supabase, job.workspaceId, userId);
  if (!hasAccess) return jsonError("You no longer have access to this business workspace.", 403);

  const statusUrl = FAL_QUEUE_URL + "/requests/" + encodeURIComponent(job.requestId) + "/status?logs=0";
  let statusResponse: Response;
  try {
    statusResponse = await fetch(statusUrl, {
      headers: { Authorization: "Key " + falKey },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return jsonError("XiAV could not check video progress. Please try again.", 502);
  }

  const statusBody = await statusResponse.json().catch(() => null) as
    | { status?: unknown; queue_position?: unknown; error?: unknown }
    | null;
  if (!statusResponse.ok || typeof statusBody?.status !== "string") {
    return jsonError("XiAV could not read the video-generation status.", 502);
  }

  if (typeof statusBody.error === "string" && statusBody.error) {
    return NextResponse.json(
      { ok: false, status: statusBody.status, error: "The video service could not complete this preview. No post was published." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (statusBody.status === "IN_QUEUE" || statusBody.status === "IN_PROGRESS") {
    return NextResponse.json(
      { ok: true, status: statusBody.status, queuePosition: statusBody.queue_position ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (statusBody.status === "FAILED" || statusBody.status === "CANCELLED") {
    return NextResponse.json(
      { ok: false, status: statusBody.status, error: "The video service could not complete this preview. No post was published." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (statusBody.status !== "COMPLETED") {
    return NextResponse.json(
      { ok: true, status: statusBody.status },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  let resultResponse: Response;
  try {
    resultResponse = await fetch(FAL_QUEUE_URL + "/requests/" + encodeURIComponent(job.requestId), {
      headers: { Authorization: "Key " + falKey },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return jsonError("The video finished, but XiAV could not retrieve its preview yet.", 502);
  }

  const resultBody = await resultResponse.json().catch(() => null) as
    | { video?: { url?: unknown; content_type?: unknown } }
    | null;
  const videoUrl = typeof resultBody?.video?.url === "string" ? resultBody.video.url : "";
  if (!resultResponse.ok || !videoUrl) return jsonError("The video finished, but its preview could not be loaded.", 502);

  let parsedVideoUrl: URL;
  try {
    parsedVideoUrl = new URL(videoUrl);
  } catch {
    return jsonError("The generated video returned an invalid preview address.", 502);
  }
  const allowedHosts = ["fal.media", "storage.googleapis.com"];
  if (
    parsedVideoUrl.protocol !== "https:" ||
    !allowedHosts.some((host) => parsedVideoUrl.hostname === host || parsedVideoUrl.hostname.endsWith("." + host))
  ) {
    return jsonError("The generated video preview address could not be verified.", 502);
  }

  return NextResponse.json(
    { ok: true, status: "COMPLETED", videoUrl, contentType: "video/mp4" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
