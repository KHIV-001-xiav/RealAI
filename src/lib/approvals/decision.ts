import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/audit";
import { executeApprovedAction } from "@/lib/approvals/execute";
import {
  canDecideApprovals,
  isApprovalActionType,
  type ApprovalActionType,
} from "@/lib/approvals/payloads";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ApprovalDecisionInput = {
  approvalId: string;
  decision: "approved" | "rejected" | "cancelled";
};

export type ApprovalDecisionResult = {
  ok: boolean;
  message: string;
  paymentUrl?: string;
};

/**
 * Shared approval execution path for the browser and authenticated native
 * mobile clients. The supplied Supabase client must represent the signed-in
 * user so database row-level security remains active.
 */
export async function decideApprovalForActor(
  supabase: SupabaseClient,
  userId: string,
  input: ApprovalDecisionInput,
): Promise<ApprovalDecisionResult> {
  if (!UUID_PATTERN.test(input.approvalId) || !["approved", "rejected", "cancelled"].includes(input.decision)) {
    return { ok: false, message: "That approval decision is not valid." };
  }

  const { data: request, error } = await supabase
    .from("approval_requests")
    .select("id,organization_id,requested_by,action_type,status,payload,title")
    .eq("id", input.approvalId)
    .maybeSingle();

  if (error || !request) {
    return { ok: false, message: "That approval request could not be found." };
  }
  if (request.status !== "pending") {
    return { ok: false, message: "This request has already been decided." };
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", request.organization_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (!membership) {
    return { ok: false, message: "You do not have access to that business workspace." };
  }

  if (input.decision === "cancelled") {
    if (request.requested_by !== userId && !canDecideApprovals(membership.role)) {
      return { ok: false, message: "Only the requester or a manager can cancel this request." };
    }
  } else if (!canDecideApprovals(membership.role)) {
    return { ok: false, message: "Only a workspace owner, admin or manager can approve or reject this action." };
  }

  if (input.decision !== "approved") {
    const { data: updated, error: updateError } = await supabase
      .from("approval_requests")
      .update({
        status: input.decision,
        decided_by: userId,
        decided_at: new Date().toISOString(),
      })
      .eq("id", request.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      return { ok: false, message: "XiAV could not record that decision. Refresh the inbox and try again." };
    }

    await recordAuditEvent({
      supabase,
      organizationId: request.organization_id,
      actorId: userId,
      eventType: "approval." + input.decision,
      resourceType: "approval_request",
      resourceId: request.id,
      details: { title: request.title },
    });

    return {
      ok: true,
      message: input.decision === "rejected"
        ? "Request rejected. No business records were changed."
        : "Request cancelled. No business records were changed.",
    };
  }

  if (!isApprovalActionType(request.action_type)) {
    return { ok: false, message: "That approval action is not supported." };
  }

  // Claim the pending request before running its action. This compare-and-set
  // prevents two devices from executing the same approval at the same time.
  const decidedAt = new Date().toISOString();
  const { data: claimed, error: claimError } = await supabase
    .from("approval_requests")
    .update({
      status: "approved",
      decided_by: userId,
      decided_at: decidedAt,
    })
    .eq("id", request.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (claimError || !claimed) {
    return { ok: false, message: "This request is already being handled or was decided elsewhere. Refresh the inbox." };
  }

  const execution = await executeApprovedAction({
    supabase,
    organizationId: request.organization_id,
    actionType: request.action_type as ApprovalActionType,
    payload: (request.payload ?? {}) as Record<string, unknown>,
  });

  const { data: updated, error: updateError } = await supabase
    .from("approval_requests")
    .update({
      status: execution.ok ? "executed" : "failed",
      executed_at: execution.ok ? new Date().toISOString() : null,
      result: { message: execution.message, ...(execution.result ?? {}) },
    })
    .eq("id", request.id)
    .eq("status", "approved")
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return {
      ok: false,
      message: execution.ok
        ? execution.message + " The action ran, but XiAV could not safely update its approval record. Contact support before retrying."
        : execution.message + " XiAV could not update the approval record; refresh before trying again.",
    };
  }

  await recordAuditEvent({
    supabase,
    organizationId: request.organization_id,
    actorId: userId,
    eventType: execution.ok ? "approval.executed" : "approval.failed",
    resourceType: "approval_request",
    resourceId: request.id,
    details: { title: request.title, message: execution.message },
  });

  const paymentUrl = typeof execution.result?.paymentUrl === "string"
    ? execution.result.paymentUrl
    : undefined;

  return {
    ok: execution.ok,
    message: execution.ok
      ? execution.message
      : execution.message + " The request is marked failed and was not treated as complete.",
    ...(paymentUrl ? { paymentUrl } : {}),
  };
}
