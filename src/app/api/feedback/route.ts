import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isFeedbackId, isFeedbackStatus, parsePublicFeedback } from "@/lib/feedback/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 8_192;

function json(message: string, status: number) {
  return NextResponse.json(
    { ok: status >= 200 && status < 300, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

async function readBody(request: NextRequest): Promise<unknown | null> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return null;
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return json("Feedback is temporarily unavailable. Please try again later.", 503);
  if (!isSameOrigin(request)) return json("Refresh XiAV and try submitting your feedback again.", 403);

  const body = await readBody(request);
  if (!body) return json("Send valid feedback details and try again.", 400);

  const parsed = parsePublicFeedback(body);
  if (!parsed.ok) return json(parsed.error, 400);

  // A filled honeypot is treated like a successful submission, but is not saved.
  if (parsed.spam) return json("Thank you. Your feedback has been received.", 201);

  try {
    const supabase = await createClient();
    const { error } = await supabase.from("site_feedback").insert(parsed.data);
    if (error) {
      console.error("[XiAV feedback submission failed]", error.code ?? "DatabaseError");
      return json("XiAV could not save your feedback. Please try again.", 503);
    }
    return json("Thank you. Your feedback has been received.", 201);
  } catch (error) {
    console.error("[XiAV feedback submission failed]", error instanceof Error ? error.name : "UnknownError");
    return json("XiAV could not save your feedback. Please try again.", 503);
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSupabaseConfigured()) return json("Feedback inbox is unavailable.", 503);
  if (!isSameOrigin(request)) return json("Refresh XiAV and try again.", 403);

  const body = await readBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json("Send a valid feedback status update.", 400);
  }

  const candidate = body as Record<string, unknown>;
  if (!isFeedbackId(candidate.id) || !isFeedbackStatus(candidate.status)) {
    return json("Choose a valid feedback item and status.", 400);
  }

  try {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const userId = !claimsError && typeof claimsData?.claims?.sub === "string"
      ? claimsData.claims.sub
      : null;
    if (!userId) return json("Sign in to the XiAV founder account to manage feedback.", 401);

    const { data: admin, error: adminError } = await supabase
      .from("xiav_platform_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (adminError || !admin) return json("You do not have access to the feedback inbox.", 403);

    const { data: updated, error } = await supabase
      .from("site_feedback")
      .update({ status: candidate.status })
      .eq("id", candidate.id)
      .select("id")
      .maybeSingle();

    if (error || !updated) {
      console.error("[XiAV feedback status update failed]", error?.code ?? "NotFound");
      return json("XiAV could not update this feedback item. Refresh and try again.", 500);
    }

    return json("Feedback status updated.", 200);
  } catch (error) {
    console.error("[XiAV feedback status update failed]", error instanceof Error ? error.name : "UnknownError");
    return json("XiAV could not update this feedback item. Try again.", 500);
  }
}
