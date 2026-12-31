import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function response(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers: NO_STORE });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

async function founderIdForRequest(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!userId) return null;
  const { data: admin, error: adminError } = await supabase
    .from("xiav_platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  return !adminError && admin ? userId : null;
}

async function writeAction(
  admin: ReturnType<typeof createPlatformAdminClient>,
  actorId: string,
  targetId: string,
  action: string,
  reason: string | null,
) {
  const { data, error } = await admin
    .from("founder_account_actions")
    .insert({
      actor_user_id: actorId,
      target_user_id: targetId,
      action,
      reason,
      outcome: "pending",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error("The account audit record could not be written. No account change was made.");
  return data.id as string;
}

async function finishAction(
  admin: ReturnType<typeof createPlatformAdminClient>,
  actionId: string,
  outcome: "completed" | "blocked" | "failed",
) {
  await admin.from("founder_account_actions").update({ outcome }).eq("id", actionId);
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return response("Refresh the Founder Console and try again.", 403);

  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > 12000) return response("The request is too large.", 413);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response("Send a valid account action.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return response("Send a valid account action.", 400);

  const input = body as Record<string, unknown>;
  const action = input.action;
  const userId = input.userId;
  if (typeof action !== "string" || !["note", "suspend", "restore", "delete"].includes(action)) {
    return response("Choose a valid account action.", 400);
  }
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) return response("Choose a valid account.", 400);

  try {
    const actorId = await founderIdForRequest();
    if (!actorId) return response("Founder access is required.", 403);

    const admin = createPlatformAdminClient();
    const { data: targetResult, error: targetError } = await admin.auth.admin.getUserById(userId);
    const target = targetResult?.user;
    if (targetError || !target) return response("This account no longer exists.", 404);

    const { data: protectedFounder, error: protectedError } = await admin
      .from("xiav_platform_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (protectedError) return response("Founder protection could not be checked. No change was made.", 503);

    if (action === "note") {
      const note = typeof input.note === "string" ? input.note.trim() : "";
      if (note.length < 3 || note.length > 2000) return response("Write a support note between 3 and 2,000 characters.", 400);
      const actionId = await writeAction(admin, actorId, userId, "support_note_added", "Private support note added.");
      const { error } = await admin.from("founder_account_notes").insert({
        account_user_id: userId,
        author_user_id: actorId,
        note,
      });
      if (error) {
        await finishAction(admin, actionId, "failed");
        return response("The private support note could not be saved.", 500);
      }
      await finishAction(admin, actionId, "completed");
      return response("Private support note saved.", 200);
    }

    if (userId === actorId || protectedFounder) {
      return response("Founder accounts are protected from suspension and deletion.", 403);
    }

    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length < 10 || reason.length > 500) return response("Enter a reason between 10 and 500 characters.", 400);

    if (action === "delete") {
      const confirmation = typeof input.confirmEmail === "string" ? input.confirmEmail.trim().toLowerCase() : "";
      const expectedEmail = (target.email ?? "").trim().toLowerCase();
      if (!expectedEmail || confirmation !== expectedEmail) return response("The confirmation email does not match this account.", 400);
      const actionId = await writeAction(admin, actorId, userId, "account_delete_requested", reason);
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        await finishAction(admin, actionId, "blocked");
        return response("XiAV could not delete this account because it is still linked to business, payment, inventory, approval or stored-file records. The owner and their business history have not been removed. Block sign-in to prevent new logins, or safely transfer and resolve those records before retrying.", 409);
      }
      await finishAction(admin, actionId, "completed");
      return response("The account was permanently deleted. Its account action history remains for audit purposes.", 200);
    }

    const isSuspend = action === "suspend";
    const actionId = await writeAction(
      admin,
      actorId,
      userId,
      isSuspend ? "sign_in_blocked" : "sign_in_restored",
      reason,
    );
    const { error } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: isSuspend ? "876000h" : "none",
    });
    if (error) {
      await finishAction(admin, actionId, "failed");
      return response("XiAV could not update this account's sign-in access.", 500);
    }
    await finishAction(admin, actionId, "completed");
    return response(isSuspend ? "New sign-ins are now blocked for this account." : "Sign-in access has been restored.", 200);
  } catch (error) {
    console.error("[Founder account action failed]", error instanceof Error ? error.name : "UnknownError");
    return response("The account action could not be completed. No success was recorded.", 500);
  }
}
