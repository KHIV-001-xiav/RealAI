import test from "node:test";
import assert from "node:assert/strict";
import { resolveVoiceApprovalCommand } from "../src/lib/approvals/voice-decision.ts";

const one = [{ id: "approval-1", title: "Create payment link for order SO-104", actionType: "create_payment_link" }];
const stock = [{ id: "approval-2", title: "Receive 12 bags of maize", actionType: "receive_stock" }];

test("ordinary voice approval resolves one pending non-payment action", () => {
  assert.deepEqual(resolveVoiceApprovalCommand("Approve it", stock), {
    kind: "decision", approvalId: "approval-2", decision: "approved",
  });
});

test("voice rejection resolves one pending action", () => {
  assert.deepEqual(resolveVoiceApprovalCommand("reject", one), {
    kind: "decision", approvalId: "approval-1", decision: "rejected",
  });
});

test("payment link approval requires a second explicit confirmation phrase", () => {
  assert.deepEqual(resolveVoiceApprovalCommand("approve", one), {
    kind: "confirm-required", title: one[0].title,
  });
  assert.deepEqual(resolveVoiceApprovalCommand("confirm payment link", one), {
    kind: "decision", approvalId: "approval-1", decision: "approved",
  });
});

test("ambiguous voice approval never chooses between multiple actions", () => {
  assert.deepEqual(resolveVoiceApprovalCommand("approve", [...one, ...stock]), { kind: "ambiguous" });
});

test("approval phrases with no visible pending action do not execute anything", () => {
  assert.deepEqual(resolveVoiceApprovalCommand("approve", []), { kind: "not-found" });
});

test("unrelated speech is not treated as an approval command", () => {
  assert.equal(resolveVoiceApprovalCommand("show my inventory", stock), null);
});
