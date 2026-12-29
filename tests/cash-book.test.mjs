import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFIRMED_SALE_STATUSES,
  formatMoney,
  isConfirmedSale,
  startOfWeekKey,
  summarizeCashBook,
} from "../src/lib/cash-book/totals.ts";
import { buildDailySpokenSummary } from "../src/lib/cash-book/daily-summary.ts";
import { PLAN_CATALOG, getPlan, isWithinPlanLimit } from "../src/lib/plans/catalog.ts";

test("cash book math uses real sales, expenses and confirmed orders only", () => {
  const today = summarizeCashBook({
    currency: "UGX",
    startKey: "2026-12-24",
    endKey: "2026-12-24",
    entries: [
      { kind: "sale", amount: 8000, currency: "UGX", occurred_on: "2026-12-24" },
      { kind: "expense", amount: 3000, currency: "UGX", occurred_on: "2026-12-24" },
      { kind: "sale", amount: 5000, currency: "UGX", occurred_on: "2026-12-23" },
    ],
    orders: [
      { status: "confirmed", total_amount: 12000, currency: "UGX", created_at: "2026-12-24T08:00:00.000Z" },
      { status: "draft", total_amount: 9000, currency: "UGX", created_at: "2026-12-24T09:00:00.000Z" },
      { status: "cancelled", total_amount: 4000, currency: "UGX", created_at: "2026-12-24T10:00:00.000Z" },
      { status: "fulfilled", total_amount: 2000, currency: "UGX", created_at: "2026-12-24T11:00:00.000Z" },
    ],
  });

  assert.equal(today.moneyIn, 22000);
  assert.equal(today.moneyOut, 3000);
  assert.equal(today.kept, 19000);
  assert.equal(today.saleCount, 1);
  assert.equal(today.confirmedOrderCount, 2);
});

test("AI sales reporting shares the same confirmed-sale statuses as the Money dashboard", () => {
  assert.deepEqual([...CONFIRMED_SALE_STATUSES], ["confirmed", "processing", "fulfilled"]);
  assert.equal(isConfirmedSale("draft"), false);
  assert.equal(isConfirmedSale("cancelled"), false);
  assert.equal(isConfirmedSale("confirmed"), true);
  assert.equal(isConfirmedSale("processing"), true);
  assert.equal(isConfirmedSale("fulfilled"), true);
});

test("empty cash books stay at zero and never invent figures", () => {
  const empty = summarizeCashBook({
    currency: "UGX",
    startKey: "2026-12-24",
    endKey: "2026-12-24",
    entries: [],
    orders: [],
  });
  assert.equal(empty.moneyIn, 0);
  assert.equal(empty.moneyOut, 0);
  assert.equal(empty.kept, 0);
  assert.match(formatMoney(0, "UGX"), /0/);
});

test("week range starts on Monday", () => {
  assert.equal(startOfWeekKey("2026-12-24"), "2026-12-21");
});

test("daily spoken summary uses real totals and plain words", () => {
  const spoken = buildDailySpokenSummary({
    itemsSold: 12,
    today: {
      moneyIn: 60000,
      moneyOut: 15000,
      kept: 45000,
      currency: "UGX",
      saleCount: 2,
      expenseCount: 1,
      confirmedOrderCount: 1,
    },
    lowStockNames: ["Maize flour"],
    inactiveCustomerCount: 1,
  });
  assert.match(spoken, /12 items/);
  assert.match(spoken, /45,000 shillings/);
  assert.match(spoken, /Maize flour/);
});

test("plan catalogue keeps prices as placeholders and limits in one place", () => {
  assert.equal(PLAN_CATALOG.free.priceLabel, "Price coming soon");
  assert.equal(PLAN_CATALOG.pro.priceLabel, "Price coming soon");
  assert.equal(getPlan("unknown").id, "free");
  assert.equal(isWithinPlanLimit(79, PLAN_CATALOG.free.limits.products), true);
  assert.equal(isWithinPlanLimit(80, PLAN_CATALOG.free.limits.products), false);
});
