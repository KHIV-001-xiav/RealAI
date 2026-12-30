import test from "node:test";
import assert from "node:assert/strict";
import { chooseMarketplacePaymentProvider } from "../src/lib/payments/marketplace-provider.ts";

test("Uganda prefers the provider with local mobile-money checkout support", () => {
  assert.equal(chooseMarketplacePaymentProvider("UGX", ["pesapal", "flutterwave"]), "flutterwave");
});

test("Kenya prefers Flutterwave for the M-Pesa checkout rail", () => {
  assert.equal(chooseMarketplacePaymentProvider("KES", ["pesapal", "flutterwave"]), "flutterwave");
});

test("local-currency buyers can still use a connected Pesapal merchant account", () => {
  assert.equal(chooseMarketplacePaymentProvider("UGX", ["pesapal"]), "pesapal");
});

test("other currencies prefer Pesapal when both live connections exist", () => {
  assert.equal(chooseMarketplacePaymentProvider("USD", ["flutterwave", "pesapal"]), "pesapal");
});

test("unknown providers and empty connections are never selected", () => {
  assert.equal(chooseMarketplacePaymentProvider("UGX", ["offline"]), null);
  assert.equal(chooseMarketplacePaymentProvider("UGX", []), null);
});
