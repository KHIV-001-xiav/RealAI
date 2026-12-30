import test from "node:test";
import assert from "node:assert/strict";
import { resolveVoicePaymentEnvironment } from "../src/lib/payments/voice-intent.ts";
import { validateApprovalPayload } from "../src/lib/approvals/payloads.ts";

const validOrderId = "5d7e9b17-1dd1-4cc9-9f92-6ea96d9d4baf";

test("voice payment requests default to sandbox", () => {
  assert.deepEqual(resolveVoicePaymentEnvironment("Create a payment link for order SO-104"), {
    ok: true,
    environment: "sandbox",
  });
});

test("live mode requires a clear live payment-link instruction", () => {
  assert.deepEqual(resolveVoicePaymentEnvironment("Create a live Pesapal payment link for order SO-104"), {
    ok: true,
    environment: "live",
  });
  assert.equal(resolveVoicePaymentEnvironment("Create a payment link for the live event").environment, "sandbox");
  assert.equal(resolveVoicePaymentEnvironment("Is live payment enabled?").environment, "sandbox");
  assert.equal(resolveVoicePaymentEnvironment("Create a payment link", "live").ok, false);
});

test("payment link approvals require a valid order and explicit environment", () => {
  assert.deepEqual(validateApprovalPayload("create_payment_link", {
    orderId: validOrderId,
    environment: "sandbox",
  }), { ok: true });
  assert.deepEqual(validateApprovalPayload("create_payment_link", {
    orderId: validOrderId,
    environment: "live",
    provider: "flutterwave",
  }), { ok: true });
  assert.deepEqual(validateApprovalPayload("create_payment_link", {
    orderId: validOrderId,
    environment: "sandbox",
    provider: "pesapal",
  }), { ok: true });
  assert.equal(validateApprovalPayload("create_payment_link", {
    orderId: validOrderId,
    environment: "sandbox",
    provider: "unsupported",
  }).ok, false);
  assert.equal(validateApprovalPayload("create_payment_link", {
    orderId: "not-an-id",
    environment: "sandbox",
  }).ok, false);
  assert.equal(validateApprovalPayload("create_payment_link", {
    orderId: validOrderId,
    environment: "production",
  }).ok, false);
});
