import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261231143000_xiav_payment_cash_book_integrity.sql", import.meta.url),
  "utf8",
);
const reconciliationActions = await readFile(
  new URL("../src/app/dashboard/payment-reconciliation-actions.ts", import.meta.url),
  "utf8",
);
const reconciliationPanel = await readFile(
  new URL("../src/components/payment-reconciliation-panel.tsx", import.meta.url),
  "utf8",
);

test("direct client updates cannot bypass the checked payment RPC", () => {
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /revoke update \(payment_status\) on table public\.orders from authenticated/i);
  assert.match(migration, /grant execute on function public\.record_order_payment\(uuid, text\)\s+to authenticated/i);
  assert.match(migration, /om\.user_id = v_user_id/i);
  assert.match(migration, /v_role not in \('owner', 'admin', 'manager', 'staff'\)/i);
});

test("manual payment confirmation creates a single linked full receipt", () => {
  assert.match(migration, /if p_payment_status not in \('unpaid', 'paid', 'under_review'\)/i);
  assert.match(migration, /insert into public\.cash_book_entries/i);
  assert.match(migration, /'Manual order payment'/i);
  assert.match(migration, /'receipt_source', v_receipt_source/i);
  assert.match(migration, /partial payments and refunds are not supported yet/i);
  assert.match(migration, /cash_book_entries_active_order_receipt_uidx/i);
});

test("verified provider callbacks write linked receipts and reversals are excluded", () => {
  assert.match(migration, /after update of status on public\.payment_attempts/i);
  assert.match(migration, /private\.capture_verified_payment_cash_book/i);
  assert.match(migration, /new\.organization_id,\s*new\.order_id,\s*new\.id,\s*'sale',\s*new\.amount/i);
  assert.match(migration, /new\.status = 'reversed' and old\.status = 'completed'/i);
  assert.match(migration, /set receipt_status = 'reversed'/i);
  assert.match(migration, /set payment_status = 'under_review'/i);
});

test("manual statements and reported transfers are not treated as verified money", () => {
  assert.match(reconciliationActions, /match_status:\s*"reported"/);
  assert.match(reconciliationActions, /None were marked verified or paid/);
  assert.match(reconciliationPanel, /It does not confirm that funds settled and it never marks an order as paid/i);
});
