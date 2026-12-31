import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [migration, recordActions] = await Promise.all([
  readFile(new URL("../supabase/migrations/20261231121500_xiav_order_stock_deduction_serialization.sql", import.meta.url), "utf8"),
  readFile(new URL("../src/app/dashboard/record-actions.ts", import.meta.url), "utf8"),
]);

const guardFunction = migration.match(
  /create or replace function private\.guard_trade_reserved_stock_movement\(\)([\s\S]*?)\$function\$;/i,
)?.[1] ?? "";

const confirmFunction = migration.match(
  /create or replace function public\.confirm_order\(p_order_id uuid\)([\s\S]*?)\$function\$;/i,
)?.[1] ?? "";

const orderRpc = recordActions.match(
  /async function runOrderRpc\([\s\S]*?(?=export async function confirmOrderRecord)/,
)?.[0] ?? "";

test("negative stock movements serialize per workspace and product before checking stock", () => {
  assert.ok(guardFunction.length > 0);
  const listingLock = guardFunction.indexOf("for update");
  const advisoryLock = guardFunction.indexOf("pg_advisory_xact_lock");
  const stockRead = guardFunction.indexOf("select coalesce(sum(sm.quantity_delta)");
  assert.ok(listingLock >= 0);
  assert.ok(advisoryLock > listingLock);
  assert.ok(stockRead > advisoryLock);
  assert.match(guardFunction, /hashtextextended\([\s\S]*?new\.organization_id::text[\s\S]*?new\.product_id::text/i);
  assert.match(guardFunction, /if v_on_hand \+ new\.quantity_delta < 0 then/i);
});

test("order confirmation locks its order and aggregates repeated product lines", () => {
  assert.ok(confirmFunction.length > 0);
  assert.match(confirmFunction, /from public\.orders\s+where id = p_order_id\s+for update/i);
  assert.match(confirmFunction, /sum\(oi\.quantity\)[\s\S]*?group by oi\.product_id\s+order by oi\.product_id/i);
  assert.match(confirmFunction, /if not exists \([\s\S]*?from public\.order_items/i);
  assert.match(confirmFunction, /if v_order\.status in \('confirmed', 'fulfilled'\)[\s\S]*?already_confirmed', true/i);
});

test("confirmation reconciles each product movement instead of skipping the whole order", () => {
  assert.match(confirmFunction, /v_existing_sale_quantity numeric\(14,3\)/i);
  assert.match(confirmFunction, /sm\.order_id = v_order\.id[\s\S]*?sm\.product_id = v_item\.product_id[\s\S]*?sm\.movement_type = 'sale'/i);
  assert.match(confirmFunction, /v_existing_sale_quantity <> -v_item\.quantity/i);
  assert.doesNotMatch(confirmFunction, /v_existing integer|if v_existing = 0/i);
});

test("an already-confirmed retry does not repeat audit or after-confirm side effects", () => {
  const retryGuard = orderRpc.indexOf("result.already_confirmed");
  const audit = orderRpc.indexOf("await recordAuditEvent");
  const afterConfirm = orderRpc.indexOf("afterOrderConfirmed");
  assert.ok(retryGuard >= 0);
  assert.ok(audit > retryGuard);
  assert.ok(afterConfirm > retryGuard);
  assert.match(orderRpc.slice(0, retryGuard), /data\s+as/);
});
