"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { recordAuditEvent } from "@/lib/audit";
import { decideApprovalForActor } from "@/lib/approvals/decision";
import {
  canRequestApprovals,
  isApprovalActionType,
  validateApprovalPayload,
  type ApprovalActionType,
} from "@/lib/approvals/payloads";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ApprovalActionResult = {
  ok: boolean;
  message: string;
  approvalId?: string;
  paymentUrl?: string;
  unavailable?: boolean;
};

async function loadActor() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "XiAV is not connected to its business database." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") {
    return { ok: false as const, message: "Your session has expired. Sign in again." };
  }
  return { ok: true as const, supabase, userId };
}

export async function createApprovalRequest(input: {
  organizationId: string;
  actionType: string;
  title: string;
  explanation: string;
  payload: Record<string, unknown>;
}): Promise<ApprovalActionResult> {
  const actor = await loadActor();
  if (!actor.ok) return actor;

  const organizationId = input.organizationId?.trim() ?? "";
  if (!UUID_PATTERN.test(organizationId) || !isApprovalActionType(input.actionType)) {
    return { ok: false, message: "That approval request is not valid." };
  }

  const validation = validateApprovalPayload(input.actionType, input.payload);
  if (!validation.ok) return validation;

  const title = input.title.trim().slice(0, 180);
  const explanation = input.explanation.trim().slice(0, 2000);
  if (!title || !explanation) {
    return { ok: false, message: "Describe what XiAV is asking permission to do." };
  }

  const { data: membership } = await actor.supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", actor.userId)
    .maybeSingle();

  if (!membership || !canRequestApprovals(membership.role)) {
    return { ok: false, message: "Your workspace role cannot request this action." };
  }

  const { data, error } = await actor.supabase
    .from("approval_requests")
    .insert({
      organization_id: organizationId,
      requested_by: actor.userId,
      action_type: input.actionType,
      status: "pending",
      title,
      explanation,
      payload: input.payload,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "42P01" || error?.code === "PGRST205") {
      return {
        ok: false,
        unavailable: true,
        message: "The approval inbox needs the latest database update. You can still confirm this action on the current screen.",
      };
    }
    return { ok: false, message: "XiAV could not save that approval request. Nothing was changed." };
  }

  await recordAuditEvent({
    supabase: actor.supabase,
    organizationId,
    actorId: actor.userId,
    eventType: "approval.requested",
    resourceType: "approval_request",
    resourceId: data.id,
    details: { action_type: input.actionType, title },
  });

  return {
    ok: true,
    approvalId: data.id,
    message: "Approval requested. Nothing will change until an authorised person approves it.",
  };
}

export async function decideApprovalRequest(input: {
  approvalId: string;
  decision: "approved" | "rejected" | "cancelled";
}): Promise<ApprovalActionResult> {
  const actor = await loadActor();
  if (!actor.ok) return actor;
  return decideApprovalForActor(actor.supabase, actor.userId, input);
}
