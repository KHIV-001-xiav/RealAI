import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261231160000_xiav_partial_payment_refund_ledger.sql", import.meta.url),
  "utf8",
);
const webActions = await readFile(new URL("../src/app/dashboard/record-actions.ts", import.meta.url), "utf8");
const webOrders = await readFile(new URL("../src/components/business-module-view.tsx", import.meta.url), "utf8");
const webLoader = await readFile(new URL("../src/app/dashboard/[section]/page.tsx", import.meta.url), "utf8");
const mobile = await readFile(new URL("../apps/mobile/App.tsx", import.meta.url), "utf8");
const cashPanel = await readFile(new URL("../src/components/cash-book-panel.tsx", import.meta.url), "utf8");
const receiptPage = await readFile(new URL("../src/app/receipt/[id]/page.tsx", import.meta.url), "utf8");

test("manual order money movements are authenticated, workspace-scoped and least-privilege", () => {
  assert.match(migration, /v_user_id is null/i);
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /om\.user_id = v_user_id/i);
  assert.match(migration, /v_role not in \('owner', 'admin', 'manager', 'staff'\)/i);
  assert.match(migration, /revoke all on function public\.record_order_cash_movement\(uuid, text, numeric, text, text, uuid\)\s+from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.record_order_cash_movement\(uuid, text, numeric, text, text, uuid\)\s+to authenticated/i);
});

test("each partial payment and refund is a separately traceable cash-book movement", () => {
  assert.match(migration, /add column if not exists request_key uuid/i);
  assert.match(migration, /add column if not exists recorded_source text/i);
  assert.match(migration, /add column if not exists payment_method text/i);
  assert.match(migration, /add column if not exists payment_reference text/i);
  assert.match(migration, /cash_book_entries_request_key_uidx/i);
  assert.match(migration, /cash_book_entries_manual_payment_reference_uidx/i);
  assert.match(migration, /drop index if exists public\.cash_book_entries_active_order_receipt_uidx/i);
  assert.match(migration, /p_movement = 'payment' then 'sale' else 'expense'/i);
  assert.match(migration, /p_movement = 'payment' then 'Customer payment' else 'Customer refund'/i);
  assert.match(migration, /'business_confirmed'/i);
  assert.match(migration, /'payment_reference', nullif/i);
});

test("amounts cannot exceed outstanding balance or the amount still refundable", () => {
  assert.match(migration, /p_amount is null\s+or p_amount <= 0/i);
  assert.match(migration, /round\(p_amount, 2\) <> p_amount/i);
  assert.match(migration, /p_amount > v_outstanding/i);
  assert.match(migration, /p_amount > v_refundable/i);
  assert.match(migration, /'mobile_money', 'bank_transfer'/i);
  assert.match(migration, /transaction reference is already recorded in this business/i);
});

test("order payment status is recalculated from cumulative receipts and refunds", () => {
  assert.match(migration, /v_received - v_refunded/i);
  assert.match(migration, /v_payment_status := 'partially_paid'/i);
  assert.match(migration, /v_payment_status := 'partially_refunded'/i);
  assert.match(migration, /v_payment_status := 'refunded'/i);
  assert.match(migration, /v_payment_status := 'paid'/i);
  assert.match(migration, /'outstanding_amount', v_outstanding/i);
  assert.match(migration, /'refundable_amount', v_refundable/i);
  assert.match(migration, /'order\.payment_received'/i);
  assert.match(migration, /'order\.payment_refunded'/i);
});

test("manual retries are idempotent and the legacy full-payment action records only the balance", () => {
  assert.match(migration, /where request_key = p_request_key/i);
  assert.match(migration, /v_existing\.id is not null/i);
  assert.match(migration, /record_order_cash_movement\(\s*v_order\.id,\s*'payment',\s*v_remaining/s);
  assert.match(migration, /'receipt_source', v_receipt_source/i);
  assert.match(migration, /v_order\.payment_status in \('paid', 'partially_paid', 'partially_refunded', 'refunded', 'under_review'\)/i);
  assert.match(migration, /pa\.status in \('completed', 'reversed', 'under_review', 'created', 'pending'\)/i);
});

test("provider-verified receipts remain separate and reversals retain their history", () => {
  assert.match(migration, /private\.capture_verified_payment_cash_book/i);
  assert.match(migration, /'provider_verified'/i);
  assert.match(migration, /new\.status = 'reversed' and old\.status = 'completed'/i);
  assert.match(migration, /set receipt_status = 'reversed'/i);
  assert.match(migration, /payment_status = 'under_review'/i);
  assert.match(migration, /payment_status in \('paid', 'partially_refunded', 'refunded'\)/i);
});

test("web dashboard loads exact order balances and records movements through the protected RPC", () => {
  assert.match(webLoader, /let orderPaymentError[\s\S]+?\.range\(offset, offset \+ 999\)/);
  assert.match(webLoader, /paid_amount: paymentTotals\.received/i);
  assert.match(webLoader, /refunded_amount: paymentTotals\.refunded/i);
  assert.match(webActions, /rpc\("record_order_cash_movement"/);
  assert.match(webOrders, /Record payment/);
  assert.match(webOrders, /Record refund/);
  assert.match(webOrders, /requestKey/);
  assert.match(webOrders, /window\.confirm/);
  assert.match(webLoader, /paid_amount: paymentTotals\.received/);
  assert.match(webLoader, /payment_ledger_available: ledgerAvailable/);
});

test("Android dashboard uses the same server-side ledger and displays the running balance", () => {
  assert.match(mobile, /rpc\("record_order_cash_movement"/);
  assert.match(mobile, /orderPaymentRows[\s\S]+?\.range\(offset,offset\+999\)/);
  assert.match(mobile, /Record payment received/);
  assert.match(mobile, /Record refund paid/);
  assert.match(mobile, /payment_ledger_available/);
  assert.match(mobile, /reversedLedgerOrderIds/);
  assert.match(mobile, /has_cash_book_entry:hasLedger/);
  assert.match(mobile, /paymentRequestKey/);
});

test("cash book and customer receipt label refunds explicitly", () => {
  assert.match(cashPanel, /Customer refund/);
  assert.match(receiptPage, /partially_refunded/);
});

const insertPolicyMigration = await readFile(
  new URL("../supabase/migrations/20261231190000_xiav_protect_order_ledger_inserts.sql", import.meta.url),
  "utf8",
);

test("browser-role cash-book inserts cannot forge order-linked or provider receipts", () => {
  assert.match(insertPolicyMigration, /drop policy if exists cash_book_entries_insert_staff/i);
  assert.match(insertPolicyMigration, /order_id is null/i);
  assert.match(insertPolicyMigration, /payment_attempt_id is null/i);
  assert.match(insertPolicyMigration, /request_key is null/i);
  assert.match(insertPolicyMigration, /receipt_status = 'recorded'/i);
  assert.match(insertPolicyMigration, /recorded_source = 'business_recorded'/i);
  assert.match(insertPolicyMigration, /payment_method is null/i);
  assert.match(insertPolicyMigration, /payment_reference is null/i);
  assert.match(insertPolicyMigration, /om\.role in \('owner', 'admin', 'manager', 'staff'\)/i);
});
