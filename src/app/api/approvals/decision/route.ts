import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";
import { decideApprovalForActor } from "@/lib/approvals/decision";

export const runtime = "nodejs";

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Native mobile approval endpoint. A valid Supabase access token identifies
 * the actor; all approval permissions and data writes are rechecked server-side.
 */
export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonError("XiAV is not connected to its business database.", 503);
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  if (!token || token.length > 4096) {
    return jsonError("Your sign-in session is missing or invalid. Sign in again.", 401);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return jsonError("That approval request is too large.", 413);
  }

  let body: { approvalId?: unknown; decision?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonError("That approval request is too large.", 413);
    body = JSON.parse(raw) as { approvalId?: unknown; decision?: unknown };
  } catch {
    return jsonError("XiAV could not read that approval decision.", 400);
  }

  const approvalId = typeof body.approvalId === "string" ? body.approvalId.trim() : "";
  const decision = body.decision;
  if (!approvalId || !["approved", "rejected", "cancelled"].includes(String(decision))) {
    return jsonError("Choose a valid approval request and decision.", 400);
  }

  try {
    const { url, publishableKey } = getSupabasePublicConfig();
    const supabase = createSupabaseClient(url, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { Authorization: "Bearer " + token },
      },
    });

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user?.id) {
      return jsonError("Your XiAV session has expired. Sign in again.", 401);
    }

    const result = await decideApprovalForActor(supabase, data.user.id, {
      approvalId,
      decision: decision as "approved" | "rejected" | "cancelled",
    });

    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("[XiAV mobile approval failed]", name);
    return jsonError("XiAV could not process that decision. Nothing new was confirmed.", 503);
  }
}
