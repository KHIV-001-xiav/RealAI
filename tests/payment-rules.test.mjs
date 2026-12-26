import test from "node:test";
import assert from "node:assert/strict";
import {
  paymentAmountMatches,
  paymentCurrencyMatches,
  normalisePesapalStatusCode,
} from "../src/lib/payments/rules.ts";

test("payment amount comparison is exact to the stored two-decimal amount", () => {
  assert.equal(paymentAmountMatches("12000.00", 12000), true);
  assert.equal(paymentAmountMatches(12000.004, 12000), true);
  assert.equal(paymentAmountMatches(12000.01, 12000), false);
  assert.equal(paymentAmountMatches("not money", 12000), false);
});

test("payment currency comparison is case insensitive but not permissive", () => {
  assert.equal(paymentCurrencyMatches("ugx", "UGX"), true);
  assert.equal(paymentCurrencyMatches("KES", "UGX"), false);
  assert.equal(paymentCurrencyMatches(null, "UGX"), false);
});

test("unknown Pesapal status codes cannot be interpreted as completed", () => {
  assert.equal(normalisePesapalStatusCode(1), 1);
  assert.equal(normalisePesapalStatusCode("2"), 2);
  assert.equal(normalisePesapalStatusCode(3), 3);
  assert.equal(normalisePesapalStatusCode(9), 0);
  assert.equal(normalisePesapalStatusCode("completed"), 0);
});
