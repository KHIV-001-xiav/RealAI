import test from "node:test";
import assert from "node:assert/strict";
import { flutterwavePaymentOptions } from "../src/lib/payments/payment-methods.ts";

test("Uganda uses cards and the local mobile money checkout", () => {
  assert.equal(flutterwavePaymentOptions("UGX"), "card, mobilemoneyuganda");
});

test("Kenya routes M-Pesa only for Kenyan shillings", () => {
  assert.equal(flutterwavePaymentOptions("KES"), "card, mpesa");
});

test("Tanzania uses its supported local mobile money method", () => {
  assert.equal(flutterwavePaymentOptions("TZS"), "card, mobilemoneytanzania");
});

test("other supported currencies fall back to card rather than promising a local wallet", () => {
  assert.equal(flutterwavePaymentOptions("USD"), "card");
});
