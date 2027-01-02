import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFIRMED_SALE_STATUSES,
  formatMoney,
  isConfirmedSale,
  startOfWeekKey,
  summarizeCashBook,
} from "../src/lib/cash-book/totals.ts";
import { readFile } from "node:fs/promises";
import { buildDailySpokenSummary } from "../src/lib/cash-book/daily-summary.ts";
import { PLAN_CATALOG, getPlan, isWithinPlanLimit } from "../src/lib/plans/catalog.ts";

const aiAgentSource = await readFile(new URL("../src/lib/ai/xiav-agent.ts", import.meta.url), "utf8");

test("cash book counts only fully paid confirmed orders as money received", () => {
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
      { status: "confirmed", payment_status: "unpaid", total_amount: 12000, currency: "UGX", created_at: "2026-12-24T08:00:00.000Z" },
      { status: "draft", payment_status: "paid", total_amount: 9000, currency: "UGX", created_at: "2026-12-24T09:00:00.000Z" },
      { status: "cancelled", payment_status: "paid", total_amount: 4000, currency: "UGX", created_at: "2026-12-24T10:00:00.000Z" },
      { status: "fulfilled", payment_status: "paid", total_amount: 2000, currency: "UGX", created_at: "2026-12-24T11:00:00.000Z" },
      { status: "processing", payment_status: "partially_paid", total_amount: 7000, currency: "UGX", created_at: "2026-12-24T12:00:00.000Z" },
      { status: "confirmed", payment_status: "paid", total_amount: 5000, currency: "UGX", created_at: "2026-12-24T13:00:00.000Z" },
      { status: "processing", payment_status: "paid", total_amount: 3000, currency: "UGX", created_at: "2026-12-24T14:00:00.000Z" },
      { status: "confirmed", payment_status: "refunded", total_amount: 1000, currency: "UGX", created_at: "2026-12-24T15:00:00.000Z" },
      { status: "confirmed", payment_status: "under_review", total_amount: 500, currency: "UGX", created_at: "2026-12-24T16:00:00.000Z" },
    ],
  });

  assert.equal(today.moneyIn, 18000);
  assert.equal(today.moneyOut, 3000);
  assert.equal(today.kept, 15000);
  assert.equal(today.saleCount, 1);
  assert.equal(today.confirmedOrderCount, 3);
});

test("linked order receipts are counted once on the receipt date, not again on the order date", () => {
  const total = summarizeCashBook({
    currency: "UGX",
    startKey: "2026-12-24",
    endKey: "2026-12-24",
    entries: [
      { kind: "sale", amount: 25000, currency: "UGX", occurred_on: "2026-12-24", receipt_status: "recorded", order_id: "order-1" },
    ],
    orders: [
      { id: "order-1", status: "confirmed", payment_status: "paid", total_amount: 25000, currency: "UGX", created_at: "2026-12-20T08:00:00.000Z", has_cash_book_entry: true },
    ],
  });
  assert.equal(total.moneyIn, 25000);
  assert.equal(total.saleCount, 1);
  assert.equal(total.confirmedOrderCount, 0);
});

test("multiple partial receipts and a customer refund are counted on their own cash-book dates", () => {
  const total = summarizeCashBook({
    currency: "UGX",
    startKey: "2026-12-31",
    endKey: "2026-12-31",
    entries: [
      { kind: "sale", amount: 30000, currency: "UGX", occurred_on: "2026-12-31", order_id: "order-3", receipt_status: "recorded" },
      { kind: "sale", amount: 20000, currency: "UGX", occurred_on: "2026-12-31", order_id: "order-3", receipt_status: "recorded" },
      { kind: "expense", amount: 5000, currency: "UGX", occurred_on: "2026-12-31", order_id: "order-3", receipt_status: "recorded" },
    ],
    orders: [
      { id: "order-3", status: "confirmed", payment_status: "partially_refunded", total_amount: 50000, currency: "UGX", created_at: "2026-12-31T08:00:00.000Z", has_cash_book_entry: true },
    ],
  });
  assert.equal(total.moneyIn, 50000);
  assert.equal(total.moneyOut, 5000);
  assert.equal(total.kept, 45000);
  assert.equal(total.saleCount, 2);
  assert.equal(total.expenseCount, 1);
  assert.equal(total.confirmedOrderCount, 0);
});

test("provider-reversed receipts are retained but excluded from money received", () => {
  const total = summarizeCashBook({
    currency: "UGX",
    startKey: "2026-12-24",
    endKey: "2026-12-24",
    entries: [
      { kind: "sale", amount: 25000, currency: "UGX", occurred_on: "2026-12-24", receipt_status: "reversed", order_id: "order-2" },
    ],
    orders: [
      { id: "order-2", status: "confirmed", payment_status: "under_review", total_amount: 25000, currency: "UGX", created_at: "2026-12-24T08:00:00.000Z", has_cash_book_entry: true },
    ],
  });
  assert.equal(total.moneyIn, 0);
  assert.equal(total.saleCount, 0);
  assert.equal(total.confirmedOrderCount, 0);
});

test("sales totals share the same confirmed statuses and exclude drafts and cancellations", () => {
  assert.deepEqual([...CONFIRMED_SALE_STATUSES], ["confirmed", "processing", "fulfilled"]);
  assert.equal(isConfirmedSale("draft"), false);
  assert.equal(isConfirmedSale("cancelled"), false);
  assert.equal(isConfirmedSale("confirmed"), true);
  assert.equal(isConfirmedSale("processing"), true);
  assert.equal(isConfirmedSale("fulfilled"), true);
  assert.match(aiAgentSource, /\.in\("status", \[\.\.\.CONFIRMED_SALE_STATUSES\]\)/);
  assert.match(aiAgentSource, /paidValue/);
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

test("XiAV tiered UGX plan catalogue keeps prices, annual savings and caps together", () => {
  assert.equal(PLAN_CATALOG.free.priceLabel, "Free");
  assert.equal(PLAN_CATALOG.start.priceMonthlyUGX, 20000);
  assert.equal(PLAN_CATALOG.start.priceAnnualUGX, 200000);
  assert.equal(PLAN_CATALOG.pro.priceMonthlyUGX, 59000);
  assert.equal(PLAN_CATALOG.pro.priceAnnualUGX, 590000);
  assert.equal(PLAN_CATALOG.business.priceMonthlyUGX, 149000);
  assert.equal(PLAN_CATALOG.business.priceAnnualUGX, 1490000);
  assert.equal(PLAN_CATALOG.pro.featured, true);
  assert.equal(getPlan("unknown").id, "free");
  assert.equal(isWithinPlanLimit(79, PLAN_CATALOG.free.limits.products), true);
  assert.equal(isWithinPlanLimit(80, PLAN_CATALOG.free.limits.products), false);
  assert.equal(isWithinPlanLimit(100000, PLAN_CATALOG.enterprise.limits.products), true);
});
