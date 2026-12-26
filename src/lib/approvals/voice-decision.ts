export type VoiceApprovalItem = {
  id: string;
  title: string;
  actionType: string;
};

export type VoiceApprovalResolution =
  | { kind: "decision"; approvalId: string; decision: "approved" | "rejected" }
  | { kind: "confirm-required"; title: string }
  | { kind: "ambiguous" }
  | { kind: "not-found" };

/**
 * Resolves short, deliberate voice approval phrases against the actions
 * currently shown to the signed-in user. The server still re-checks identity,
 * workspace membership and approval role before executing anything.
 */
export function resolveVoiceApprovalCommand(
  spoken: string,
  pending: VoiceApprovalItem[],
): VoiceApprovalResolution | null {
  const phrase = spoken.trim().toLowerCase().replace(/[.!?]+$/g, "").replace(/\s+/g, " ");

  const reject = /^(?:no\s+)?(?:reject|decline)(?:\s+(?:it|that|this|action|request))?$/.test(phrase);
  const approve = /^(?:yes\s+)?(?:approve|accept)(?:\s+(?:it|that|this|action|request))?$/.test(phrase);
  const confirmPayment = /^(?:yes\s+)?confirm\s+(?:the\s+)?payment\s+link$/.test(phrase);

  if (!reject && !approve && !confirmPayment) return null;
  if (pending.length === 0) return { kind: "not-found" };
  if (pending.length !== 1) return { kind: "ambiguous" };

  const item = pending[0];
  if (confirmPayment) {
    return item.actionType === "create_payment_link"
      ? { kind: "decision", approvalId: item.id, decision: "approved" }
      : { kind: "not-found" };
  }

  if (reject) {
    return { kind: "decision", approvalId: item.id, decision: "rejected" };
  }

  if (item.actionType === "create_payment_link") {
    return { kind: "confirm-required", title: item.title };
  }

  return { kind: "decision", approvalId: item.id, decision: "approved" };
}
