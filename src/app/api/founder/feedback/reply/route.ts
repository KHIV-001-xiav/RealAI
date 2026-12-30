import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isFeedbackId } from "@/lib/feedback/validation";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { sendResendEmail } from "@/lib/email/resend";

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

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return json("The founder reply service is unavailable.", 503);
  if (!isSameOrigin(request)) return json("Refresh XiAV and try again.", 403);

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json("The reply is too large.", 413);
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json("The reply is too large.", 413);
    body = JSON.parse(raw) as unknown;
  } catch {
    return json("Send a valid reply.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json("Send a valid reply.", 400);
  }

  const candidate = body as Record<string, unknown>;
  const id = candidate.id;
  const message = typeof candidate.message === "string" ? candidate.message.trim() : "";

  if (!isFeedbackId(id) || message.length < 5 || message.length > 4000) {
    return json("Choose a feedback item and write a reply between 5 and 4,000 characters.", 400);
  }

  try {
    const sessionClient = await createClient();
    const { data: claimsData, error: claimsError } = await sessionClient.auth.getClaims();
    const userId = !claimsError && typeof claimsData?.claims?.sub === "string"
      ? claimsData.claims.sub
      : null;
    if (!userId) return json("Sign in to the founder account to reply.", 401);

    const { data: founder, error: founderError } = await sessionClient
      .from("xiav_platform_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (founderError || !founder) return json("You do not have access to founder replies.", 403);

    const admin = createPlatformAdminClient();
    const { data: feedback, error: feedbackError } = await admin
      .from("site_feedback")
      .select("id,contact_email,display_name")
      .eq("id", id)
      .maybeSingle();

    if (feedbackError || !feedback) return json("That feedback item could not be found.", 404);
    const recipient = typeof feedback.contact_email === "string" ? feedback.contact_email : "";
    if (!recipient) return json("This visitor did not provide an email address.", 422);

    const greeting = typeof feedback.display_name === "string" && feedback.display_name.trim()
      ? feedback.display_name.trim()
      : "there";
    const sent = await sendResendEmail({
      to: recipient,
      subject: "Re: Your feedback to XiAV",
      text: "Hello " + greeting + ",\n\n" +
        message +
        "\n\nThank you for helping us improve XiAV.\n\nXiAV Team",
    });

    if (!sent.ok) return json(sent.message, 503);

    const { error: auditError } = await admin.from("site_feedback_replies").insert({
      feedback_id: id,
      replied_by: userId,
      recipient_email: recipient,
      message,
    });

    if (auditError) {
      console.error("[XiAV founder reply audit failed]", auditError.code ?? "DatabaseError");
    }

    return json("Your email reply was sent.", 200);
  } catch (error) {
    console.error("[XiAV founder reply failed]", error instanceof Error ? error.name : "UnknownError");
    return json("The email reply could not be sent. Check the email service configuration.", 500);
  }
}
