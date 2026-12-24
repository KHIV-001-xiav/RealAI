import test from "node:test";
import assert from "node:assert/strict";
import { summarizeDashboard, formatCurrencyTotals } from "../src/lib/dashboard/metrics.ts";
import { validateApprovalPayload, canDecideApprovals } from "../src/lib/approvals/payloads.ts";
import { summarizeCustomerActivity, followUpDraft } from "../src/lib/crm/customer-activity.ts";

test("dashboard metrics use only recorded orders and never invent sales", () => {
  const metrics = summarizeDashboard({
    now: new Date("2026-12-24T12:00:00.000Z"),
    stockComplete: true,
    customers: [
      { id: "c1", is_active: true },
      { id: "c2", is_active: false },
    ],
    products: [
      { quantity: 2, reorder_level: 5 },
      { quantity: 20, reorder_level: 5 },
    ],
    orders: [
      { status: "confirmed", payment_status: "paid", total_amount: 10000, currency: "UGX", created_at: "2026-12-24T08:00:00.000Z" },
      { status: "draft", payment_status: "unpaid", total_amount: 4000, currency: "UGX", created_at: "2026-12-23T08:00:00.000Z" },
      { status: "cancelled", payment_status: "unpaid", total_amount: 9000, currency: "UGX", created_at: "2026-12-24T09:00:00.000Z" },
    ],
  });

  assert.equal(metrics.customerCount, 1);
  assert.equal(metrics.orderCount, 3);
  assert.equal(metrics.lowStockCount, 1);
  assert.equal(metrics.unpaidOrderCount, 1);
  assert.deepEqual(metrics.recordedSales, [{ currency: "UGX", amount: 14000 }]);
  assert.deepEqual(metrics.paidSales, [{ currency: "UGX", amount: 10000 }]);
  assert.equal(metrics.salesByDay.at(-1)?.totals[0]?.amount, 10000);
  assert.match(formatCurrencyTotals(metrics.paidSales), /10,000|10000/);
});

test("empty businesses produce empty dashboard figures", () => {
  const metrics = summarizeDashboard({
    orders: [],
    products: [],
    customers: [],
    stockComplete: true,
  });
  assert.equal(metrics.recordedSales.length, 0);
  assert.equal(formatCurrencyTotals(metrics.recordedSales), "UGX 0");
  assert.equal(metrics.lowStockCount, 0);
});

test("approval payloads reject incomplete write requests", () => {
  assert.equal(validateApprovalPayload("create_customer", { name: "Jane" }).ok, true);
  assert.equal(validateApprovalPayload("create_customer", { name: "" }).ok, false);
  assert.equal(validateApprovalPayload("confirm_order", { orderId: "not-a-uuid" }).ok, false);
  assert.equal(validateApprovalPayload("receive_stock", { productId: "11111111-1111-4111-8111-111111111111", quantity: 0 }).ok, false);
  assert.equal(canDecideApprovals("staff"), false);
  assert.equal(canDecideApprovals("owner"), true);
});

test("customer activity identifies repeat and inactive buyers from real orders", () => {
  const now = new Date("2026-12-24T00:00:00.000Z");
  const repeat = summarizeCustomerActivity("c1", [
    { customer_id: "c1", created_at: "2026-12-01T00:00:00.000Z", status: "confirmed" },
    { customer_id: "c1", created_at: "2026-12-20T00:00:00.000Z", status: "fulfilled" },
    { customer_id: "c2", created_at: "2026-12-20T00:00:00.000Z", status: "confirmed" },
  ], now);
  assert.equal(repeat.repeatCustomer, true);
  assert.equal(repeat.inactiveCustomer, false);

  const inactive = summarizeCustomerActivity("c1", [
    { customer_id: "c1", created_at: "2026-09-01T00:00:00.000Z", status: "fulfilled" },
  ], now);
  assert.equal(inactive.inactiveCustomer, true);
  assert.match(followUpDraft({ customerName: "Jane", businessName: "Khiv Trading", lastOrderAt: inactive.lastOrderAt }), /Jane/);
});
