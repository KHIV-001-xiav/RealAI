import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney, resolveCurrency } from "../src/lib/money/currency.ts";
import { formatCurrencyTotals } from "../src/lib/dashboard/metrics.ts";
import { toSpokenText } from "../src/lib/speech/to-spoken-text.ts";
import { NAV_ITEMS } from "../src/lib/copy/plain.ts";
import { badgeForApp } from "../src/lib/dashboard/badge-for-app.ts";

test("missing or invalid currency defaults to UGX without inventing another code", () => {
  assert.equal(resolveCurrency(undefined), "UGX");
  assert.equal(resolveCurrency(null), "UGX");
  assert.equal(resolveCurrency(""), "UGX");
  assert.equal(resolveCurrency("  "), "UGX");
  assert.equal(resolveCurrency("US$"), "UGX");
  assert.equal(resolveCurrency("ugx"), "UGX");
  assert.equal(resolveCurrency("KES"), "KES");
});

test("money is shown as a code and grouped amount, and spoken as shillings", () => {
  assert.equal(formatMoney(0, ""), "UGX 0");
  assert.equal(formatMoney(15000, "UGX"), "UGX 15,000");
  assert.equal(formatMoney(15000, null), "UGX 15,000");
  assert.equal(formatCurrencyTotals([]), "UGX 0");
  assert.match(toSpokenText(formatMoney(15000, "")), /15,000 shillings/);
  assert.equal(toSpokenText(formatMoney(0, "")).includes("dollar"), false);
});

test("saved business currency is kept when it is a real code", () => {
  assert.equal(formatMoney(2000, "KES"), "KES 2,000");
});

test("launcher keeps every existing shop app and only badges real counts", () => {
  assert.deepEqual(
    NAV_ITEMS.map((item) => item.shortLabel),
    ["Today", "Money", "Customers", "Stock", "Orders", "Talk to XiAV", "Needs OK", "My shop", "Riders", "Suppliers", "Supplies", "Plans"],
  );
  assert.equal(NAV_ITEMS.find((item) => item.id === "today")?.href, "/dashboard/today");
  assert.equal(badgeForApp("approvals", { approvals: 3, orders: 0, stock: null }), 3);
  assert.equal(badgeForApp("orders", { approvals: 3, orders: 0, stock: null }), 0);
  assert.equal(badgeForApp("inventory", { approvals: 3, orders: 0, stock: null }), null);
  assert.equal(badgeForApp("money", { approvals: 3, orders: 2, stock: 1 }), null);
});
