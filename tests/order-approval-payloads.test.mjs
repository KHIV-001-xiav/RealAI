import test from "node:test";
import assert from "node:assert/strict";
import { validateApprovalPayload } from "../src/lib/approvals/payloads.ts";

const validProductId = "123e4567-e89b-42d3-a456-426614174000";

test("order approval accepts valid product lines", () => {
  assert.deepEqual(validateApprovalPayload("create_order", {
    customerId: null,
    lines: [{ productId: validProductId, quantity: 2.5 }],
  }), { ok: true });
});

test("order approval rejects missing or invalid product IDs", () => {
  assert.deepEqual(validateApprovalPayload("create_order", {
    lines: [{ productId: "not-a-uuid", quantity: 1 }],
  }), { ok: false, message: "Choose a valid product for every order line." });
});

test("order approval rejects zero, negative, excessive and imprecise quantities", () => {
  for (const quantity of [0, -1, 1.0009, 1_000_000_001, Number.NaN]) {
    assert.equal(validateApprovalPayload("create_order", {
      lines: [{ productId: validProductId, quantity }],
    }).ok, false);
  }
});

test("order approval rejects an invalid optional customer ID", () => {
  assert.deepEqual(validateApprovalPayload("create_order", {
    customerId: "wrong-id",
    lines: [{ productId: validProductId, quantity: 1 }],
  }), { ok: false, message: "Choose a valid customer for this order." });
});

test("order approval rejects excessive line counts", () => {
  assert.equal(validateApprovalPayload("create_order", {
    lines: Array.from({ length: 51 }, () => ({ productId: validProductId, quantity: 1 })),
  }).ok, false);
});
