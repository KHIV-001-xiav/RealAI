import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const schemaPath = fileURLToPath(new URL("../supabase/schema.sql", import.meta.url));
const sql = readFileSync(schemaPath, "utf8");
const failures = [];

function requireMatch(pattern, message) {
  if (!pattern.test(sql)) failures.push(message);
}

function forbidMatch(pattern, message) {
  if (pattern.test(sql)) failures.push(message);
}

const tables = [
  "organisations",
  "organisation_members",
  "customers",
  "products",
  "stock_movements",
  "orders",
  "order_items",
  "audit_events"
];

for (const table of tables) {
  requireMatch(
    new RegExp("create table public\\." + table + "\\b", "i"),
    "Missing public table: " + table
  );
  requireMatch(
    new RegExp("alter table public\\." + table + " enable row level security", "i"),
    "RLS must be enabled on public." + table
  );
}

requireMatch(/create or replace view public\.product_stock_balances\s+with\s*\(security_invoker\s*=\s*true\)/i,
  "Stock balance view must use security_invoker = true.");

requireMatch(/grant select on public\.audit_events to authenticated;/i,
  "Workspace owners/admins need read access to audit events.");
forbidMatch(/grant\s+[^;]*\binsert\b[^;]*\bon\s+public\.audit_events\s+to\s+authenticated/i,
  "Clients must not have INSERT permission on audit_events.");
forbidMatch(/create policy [^;]*\bon public\.audit_events for insert\b/i,
  "Clients must not have an audit_events INSERT policy.");

requireMatch(/create or replace function private\.log_order_created\(\)[\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?auth\.uid\(\)[\s\S]*?insert into public\.audit_events/i,
  "Order creation audit trigger must be private, SECURITY DEFINER, fixed-search-path, and actor-checked.");
requireMatch(/revoke all on function private\.log_order_created\(\)\s+from public, anon, authenticated;/i,
  "Order creation trigger function must not be directly executable by API roles.");
requireMatch(/create constraint trigger orders_log_creation[\s\S]*?deferrable initially deferred[\s\S]*?execute function private\.log_order_created\(\)/i,
  "Order creation audit must run after order lines are inserted.");

requireMatch(/create or replace function private\.log_order_status_changed\(\)[\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?auth\.uid\(\)[\s\S]*?insert into public\.audit_events/i,
  "Order status audit trigger must be private, SECURITY DEFINER, fixed-search-path, and actor-checked.");
requireMatch(/revoke all on function private\.log_order_status_changed\(\)\s+from public, anon, authenticated;/i,
  "Order status trigger function must not be directly executable by API roles.");
requireMatch(/create trigger orders_status_audit[\s\S]*?when \(old\.status is distinct from new\.status\)[\s\S]*?execute function private\.log_order_status_changed\(\)/i,
  "Order status audit trigger must only record real status changes.");

requireMatch(/create policy "staff can create orders"[\s\S]*?status = 'draft'[\s\S]*?organisation\.base_currency = orders\.currency/i,
  "Direct order creation must be restricted to authenticated creators, draft status, and workspace currency.");
requireMatch(/create policy "staff can add verified-price lines to draft orders"[\s\S]*?order_row\.status = 'draft'[\s\S]*?order_row\.created_by = \(select auth\.uid\(\)\)[\s\S]*?product\.selling_price_minor = order_items\.unit_price_minor/i,
  "Order lines must belong to the authenticated creator's draft and match the active catalogue price.");
requireMatch(/create policy "staff can record stock movements"[\s\S]*?actor_id = \(select auth\.uid\(\)\)/i,
  "Stock movement records must bind actor_id to the signed-in user.");

requireMatch(/create or replace function private\.guard_order_status_transition\(\)[\s\S]*?security invoker[\s\S]*?transition_allowed/i,
  "Order status transitions must remain checked by an invoker trigger.");
requireMatch(/revoke all on function private\.guard_order_status_transition\(\)\s+from public, anon, authenticated;/i,
  "Status guard trigger function must not be directly executable.");
requireMatch(/create or replace function public\.create_order_with_items\([\s\S]*?security invoker[\s\S]*?private\.has_org_role/i,
  "Order creation RPC must remain SECURITY INVOKER and perform workspace role checks.");

requireMatch(/grant select, insert on public\.orders to authenticated;/i,
  "Authenticated users need the RLS-protected order creation path.");
requireMatch(/grant select, insert on public\.order_items to authenticated;/i,
  "Authenticated users need the RLS-protected order line creation path.");
forbidMatch(/grant\s+[^;]*\b(?:update|delete|all)\b[^;]*\bon public\.stock_movements\s+to authenticated/i,
  "Stock movement ledger must remain append-only for authenticated clients.");

const publicFunctionDefinitions = [
  ...sql.matchAll(/create\s+or\s+replace\s+function\s+public\.[a-z_][a-z0-9_]*\s*\([\s\S]*?\$\$;/gi)
].map(([definition]) => definition);
if (publicFunctionDefinitions.some((definition) => /security\s+definer/i.test(definition))) {
  failures.push("SECURITY DEFINER functions must not be created in the exposed public schema.");
}

const definerFunctionDefinitions = [
  ...sql.matchAll(/create\s+or\s+replace\s+function\s+[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\s*\([\s\S]*?\$\$;/gi)
].map(([definition]) => definition)
  .filter((definition) => /security\s+definer/i.test(definition));
for (const definition of definerFunctionDefinitions) {
  if (!/set\s+search_path\s*=\s*''/i.test(definition)) {
    failures.push("Every SECURITY DEFINER function must use an empty search_path.");
    break;
  }
}

if (failures.length > 0) {
  console.error("XiAV schema security checks failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else {
  console.log("XiAV schema security checks passed for " + tables.length + " RLS-protected tables.");
}
