import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 512_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATFORMS = new Set(["Instagram", "Facebook", "WhatsApp Status", "TikTok", "YouTube Shorts", "X"]);
const ASPECT_RATIOS = new Set(["9:16", "16:9", "1:1"]);
const EDIT_FIELDS = "id,organization_id,created_by,updated_by,title,platform,aspect_ratio,duration_seconds,edit_json,status,created_at,updated_at";

type ProjectBody = {
  id?: unknown;
  workspaceId?: unknown;
  title?: unknown;
  platform?: unknown;
  aspectRatio?: unknown;
  durationSeconds?: unknown;
  editJson?: unknown;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function cleanText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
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

  const role = String(membership.data.role);
  return {
    ok: ["owner", "admin", "manager", "staff"].includes(role),
    role,
  };
}

function validateEdit(editJson: unknown, workspaceId: string, supabaseUrl: string): editJson is Record<string, unknown> {
  if (!isRecord(editJson) || !isRecord(editJson.timeline)) return false;
  const tracks = editJson.timeline.tracks;
  if (!Array.isArray(tracks) || tracks.length < 1 || tracks.length > 8) return false;

  let clipCount = 0;
  for (const track of tracks) {
    if (!isRecord(track) || !Array.isArray(track.clips)) return false;
    clipCount += track.clips.length;
    if (clipCount > 120) return false;
    for (const clip of track.clips) {
      if (!isRecord(clip) || !isRecord(clip.asset)) return false;
      const asset = clip.asset;
      if (!["image", "video", "audio", "rich-text", "svg"].includes(String(asset.type))) return false;
      if (asset.src !== undefined) {
        if (typeof asset.src !== "string" || asset.src.length > 4096) return false;
        if (asset.src.startsWith("data:image/svg+xml")) continue;
        let source: URL;
        try {
          source = new URL(asset.src);
        } catch {
          return false;
        }
        const expectedOrigin = new URL(supabaseUrl).origin;
        const privateMediaPrefix = "/storage/v1/object/sign/marketing-video-assets/" + workspaceId + "/";
        const publicProductPrefix = "/storage/v1/object/public/product-images/" + workspaceId + "/";
        if (
          source.protocol !== "https:" ||
          source.origin !== expectedOrigin ||
          (!source.pathname.startsWith(privateMediaPrefix) && !source.pathname.startsWith(publicProductPrefix))
        ) return false;
      } else if (["image", "video", "audio"].includes(String(asset.type))) {
        return false;
      }
    }
  }

  return true;
}

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return jsonError("XiAV is not connected to its business database.", 503);

  const workspaceId = request.nextUrl.searchParams.get("workspaceId")?.trim() ?? "";
  if (!UUID_PATTERN.test(workspaceId)) return jsonError("Choose a valid business workspace.", 400);

  const { supabase, userId } = await getContext();
  if (!userId) return jsonError("Your XiAV session has expired. Sign in again.", 401);

  const access = await verifyWorkspace(supabase, workspaceId, userId);
  if (!access.ok) return jsonError("You do not have access to that business workspace.", 403);

  const { data, error } = await supabase
    .from("marketing_video_projects")
    .select(EDIT_FIELDS)
    .eq("organization_id", workspaceId)
    .eq("status", "draft")
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("[XiAV video project read failed]", error.code ?? "DatabaseError");
    return jsonError("Saved video projects could not be loaded. Please refresh and try again.", 500);
  }

  return NextResponse.json(
    { ok: true, projects: data ?? [] },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return jsonError("XiAV is not connected to its business database.", 503);

  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return jsonError("This request could not be verified. Refresh XiAV and try again.", 403);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError("This video project is too large to save.", 413);
  }

  let body: ProjectBody;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return jsonError("This video project is too large to save.", 413);
    body = JSON.parse(raw) as ProjectBody;
  } catch {
    return jsonError("Send the video project as valid JSON.", 400);
  }

  const id = cleanText(body.id, 80);
  const workspaceId = cleanText(body.workspaceId, 80);
  const title = cleanText(body.title, 120);
  const platform = cleanText(body.platform, 40);
  const aspectRatio = cleanText(body.aspectRatio, 10);
  const durationSeconds = typeof body.durationSeconds === "number" ? body.durationSeconds : Number.NaN;
  const editJson = body.editJson;

  if (!UUID_PATTERN.test(workspaceId)) return jsonError("Choose a valid business workspace.", 400);
  if (id && !UUID_PATTERN.test(id)) return jsonError("This saved video project ID is invalid.", 400);
  if (!title || !PLATFORMS.has(platform) || !ASPECT_RATIOS.has(aspectRatio)) {
    return jsonError("Check the project name, platform and aspect ratio.", 400);
  }
  if (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 900) {
    return jsonError("The project duration must be between 0 and 900 seconds.", 400);
  }
  const { url: supabaseUrl } = getSupabasePublicConfig();
  if (!validateEdit(editJson, workspaceId, supabaseUrl)) {
    return jsonError("The editor returned an invalid timeline. Reload the project and try again.", 400);
  }

  const serialized = JSON.stringify(editJson);
  if (serialized.length > 400_000) return jsonError("This project timeline is too large to save.", 413);

  const { supabase, userId } = await getContext();
  if (!userId) return jsonError("Your XiAV session has expired. Sign in again.", 401);

  const access = await verifyWorkspace(supabase, workspaceId, userId);
  if (!access.ok) return jsonError("Only workspace owners, admins, managers and staff can save video projects.", 403);

  const values = {
    organization_id: workspaceId,
    title,
    platform,
    aspect_ratio: aspectRatio,
    duration_seconds: durationSeconds,
    edit_json: editJson,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };

  if (id) {
    const { data, error } = await supabase
      .from("marketing_video_projects")
      .update(values)
      .eq("id", id)
      .eq("organization_id", workspaceId)
      .select(EDIT_FIELDS)
      .maybeSingle();

    if (error || !data) {
      console.error("[XiAV video project update failed]", error?.code ?? "NotFoundOrForbidden");
      return jsonError("This video project could not be updated. You may not have permission to edit it.", 403);
    }

    return NextResponse.json(
      { ok: true, project: data, saved: "updated" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const { data, error } = await supabase
    .from("marketing_video_projects")
    .insert({
      ...values,
      created_by: userId,
      status: "draft",
    })
    .select(EDIT_FIELDS)
    .single();

  if (error || !data) {
    console.error("[XiAV video project save failed]", error?.code ?? "DatabaseError");
    return jsonError("This video project could not be saved. Please try again.", 500);
  }

  return NextResponse.json(
    { ok: true, project: data, saved: "created" },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
