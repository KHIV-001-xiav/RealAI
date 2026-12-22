import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 24_576;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORMS = new Set(["Instagram", "Facebook", "WhatsApp Status", "TikTok", "YouTube Shorts", "X"]);
const GOALS = new Set([
  "Increase product enquiries",
  "Announce a new product",
  "Promote a confirmed restock",
  "Build brand awareness",
  "Educate potential customers",
]);
const TONES = new Set([
  "Warm and trustworthy",
  "Confident and bold",
  "Friendly and conversational",
  "Professional and informative",
]);
const LANGUAGES = new Set(["English", "Luganda", "Swahili", "Runyankole", "Ateso", "Lusoga"]);

type CampaignBody = {
  id?: unknown;
  workspaceId?: unknown;
  productId?: unknown;
  title?: unknown;
  platform?: unknown;
  goal?: unknown;
  tone?: unknown;
  language?: unknown;
  audience?: unknown;
  campaignDetails?: unknown;
  callToAction?: unknown;
  draftContent?: unknown;
};

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function getContext() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  return { supabase, userId };
}

async function verifyWorkspace(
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

  if (membership.error || workspace.error || !membership.data || !workspace.data) {
    return { ok: false as const, role: null };
  }
  const role = membership.data.role as string;
  if (!["owner", "admin", "manager", "staff"].includes(role)) {
    return { ok: false as const, role };
  }
  return { ok: true as const, role };
}

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return errorResponse("XiAV is not connected to its business database.", 503);

  const workspaceId = request.nextUrl.searchParams.get("workspaceId")?.trim() ?? "";
  if (!UUID_PATTERN.test(workspaceId)) return errorResponse("Choose a valid business workspace.", 400);

  const { supabase, userId } = await getContext();
  if (!userId) return errorResponse("Your XiAV session has expired. Sign in again.", 401);

  const membership = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("organization_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  const workspace = await supabase
    .from("organizations")
    .select("id")
    .eq("id", workspaceId)
    .eq("is_archived", false)
    .maybeSingle();

  if (membership.error || workspace.error || !membership.data || !workspace.data) {
    return errorResponse("You do not have access to that business workspace.", 403);
  }

  const { data, error } = await supabase
    .from("marketing_campaigns")
    .select("id,organization_id,product_id,product_name_snapshot,title,platform,goal,tone,language,audience,campaign_details,call_to_action,draft_content,status,created_at,updated_at")
    .eq("organization_id", workspaceId)
    .eq("status", "draft")
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("[XiAV campaign library read failed]", error.code ?? "DatabaseError");
    return errorResponse("Saved campaigns could not be loaded. Please refresh and try again.", 500);
  }

  return NextResponse.json(
    { ok: true, campaigns: data ?? [] },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return errorResponse("XiAV is not connected to its business database.", 503);

  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return errorResponse("This request could not be verified. Refresh XiAV and try again.", 403);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return errorResponse("This campaign is too large to save.", 413);
  }

  let body: CampaignBody;
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return errorResponse("This campaign is too large to save.", 413);
    body = JSON.parse(rawBody) as CampaignBody;
  } catch {
    return errorResponse("Send the campaign as valid JSON.", 400);
  }

  const workspaceId = cleanText(body.workspaceId, 80);
  const campaignId = cleanText(body.id, 80);
  const productId = cleanText(body.productId, 80);
  const title = cleanText(body.title, 160);
  const platform = cleanText(body.platform, 40);
  const goal = cleanText(body.goal, 100);
  const tone = cleanText(body.tone, 100);
  const language = cleanText(body.language, 100);
  const audience = cleanText(body.audience, 120);
  const campaignDetails = cleanText(body.campaignDetails, 240);
  const callToAction = cleanText(body.callToAction, 100);
  const draftContent = cleanText(body.draftContent, 12_000);

  if (!UUID_PATTERN.test(workspaceId)) return errorResponse("Choose a valid business workspace.", 400);
  if (campaignId && !UUID_PATTERN.test(campaignId)) return errorResponse("This saved campaign ID is invalid.", 400);
  if (productId && !UUID_PATTERN.test(productId)) return errorResponse("Choose a valid product.", 400);
  if (!title || !PLATFORMS.has(platform) || !GOALS.has(goal) || !TONES.has(tone) || !LANGUAGES.has(language)) {
    return errorResponse("Check the campaign title, platform, goal, tone and language.", 400);
  }
  if (!draftContent) return errorResponse("Generate or write campaign content before saving.", 400);

  const { supabase, userId } = await getContext();
  if (!userId) return errorResponse("Your XiAV session has expired. Sign in again.", 401);

  const access = await verifyWorkspace(supabase, workspaceId, userId);
  if (!access.ok) return errorResponse("You need an active workspace membership with staff access or higher to save campaigns.", 403);

  let productName: string | null = null;
  if (productId) {
    const { data: product, error } = await supabase
      .from("products")
      .select("id,name")
      .eq("id", productId)
      .eq("organization_id", workspaceId)
      .eq("is_active", true)
      .maybeSingle();
    if (error || !product) return errorResponse("That active product does not belong to this workspace.", 400);
    productName = product.name;
  }

  const values = {
    organization_id: workspaceId,
    product_id: productId || null,
    product_name_snapshot: productName,
    title,
    platform,
    goal,
    tone,
    language,
    audience: audience || null,
    campaign_details: campaignDetails || null,
    call_to_action: callToAction || null,
    draft_content: draftContent,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };

  if (campaignId) {
    const { data, error } = await supabase
      .from("marketing_campaigns")
      .update(values)
      .eq("id", campaignId)
      .eq("organization_id", workspaceId)
      .select("id,organization_id,product_id,product_name_snapshot,title,platform,goal,tone,language,audience,campaign_details,call_to_action,draft_content,status,created_at,updated_at")
      .maybeSingle();

    if (error || !data) {
      console.error("[XiAV campaign update failed]", error?.code ?? "NotFoundOrForbidden");
      return errorResponse("This campaign could not be updated. You may not have permission to edit it.", 403);
    }

    return NextResponse.json(
      { ok: true, campaign: data, saved: "updated" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const { data, error } = await supabase
    .from("marketing_campaigns")
    .insert({
      ...values,
      created_by: userId,
      status: "draft",
    })
    .select("id,organization_id,product_id,product_name_snapshot,title,platform,goal,tone,language,audience,campaign_details,call_to_action,draft_content,status,created_at,updated_at")
    .single();

  if (error || !data) {
    console.error("[XiAV campaign save failed]", error?.code ?? "DatabaseError");
    return errorResponse("This campaign could not be saved. Please try again.", 500);
  }

  return NextResponse.json(
    { ok: true, campaign: data, saved: "created" },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
