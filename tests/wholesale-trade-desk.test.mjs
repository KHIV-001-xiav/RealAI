import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const desk = await readFile(new URL("../src/components/wholesale-trade-desk.tsx", import.meta.url), "utf8");
const route = await readFile(new URL("../src/app/dashboard/marketplace/trade/page.tsx", import.meta.url), "utf8");
const marketplace = await readFile(new URL("../src/app/marketplace/page.tsx", import.meta.url), "utf8");

test("web wholesale desk is authenticated and scoped to the signed-in user's workspaces", () => {
  assert.match(route, /supabase\.auth\.getClaims\(\)/);
  assert.match(route, /organization_members/);
  assert.match(route, /\.eq\("user_id", userId\)/);
  assert.match(route, /\.in\("id", organizationIds\)/);
  assert.match(route, /<WholesaleTradeDesk workspaces=\{workspaces\} userId=\{userId\}/);
  assert.match(desk, /createClient\(\)/);
});

test("buyer demand and supplier quotations reuse XiAV's existing trade records", () => {
  assert.match(desk, /from\("demand_requests"\)\.insert/);
  assert.match(desk, /rpc\("list_my_demand_requests"/);
  assert.match(desk, /from\("demand_matches"\)/);
  assert.match(desk, /from\("supplier_offers"\)\.insert/);
  assert.match(desk, /rpc\("select_trade_offer"/);
  assert.match(desk, /rpc\("respond_trade_agreement"/);
  assert.match(desk, /rpc\("confirm_trade_agreement"/);
});

test("supply listings and quotations are gated by seller verification and recorded stock", () => {
  assert.match(desk, /verification_status === "verified"/);
  assert.match(desk, /profilePublished && !verified/);
  assert.match(desk, /available > recordedStock/);
  assert.match(desk, /stock_movements/);
  assert.match(desk, /quantity > Math\.min\(Number\(currentListing\.available_quantity\), stockOnHand\)/);
  assert.match(desk, /not an accepted order or stock reservation|does not reserve stock/);
});

test("supplier delivery and buyer receipt remain separate, human-confirmed states", () => {
  assert.match(desk, /rpc\("dispatch_trade_agreement"/);
  assert.match(desk, /rpc\("confirm_trade_receipt"/);
  assert.match(desk, /Mark dispatched/);
  assert.match(desk, /Confirm goods received/);
  assert.match(desk, /The supplier arranges delivery/);
});

test("marketplace payment uses the existing server checkout and never exposes credentials", () => {
  assert.match(desk, /fetch\("\/api\/payments\/trade-agreement"/);
  assert.match(desk, /Authorization: "Bearer " \+ accessToken/);
  assert.match(desk, /!\["xiav\.business", "www\.xiav\.business"\]\.includes\(checkout\.hostname\)/);
  assert.doesNotMatch(desk, /SUPABASE_SERVICE_ROLE_KEY|service_role|NEXT_PUBLIC_.*SECRET/i);
});

test("public wholesale discovery links to the authenticated Trade Desk", () => {
  assert.match(marketplace, /view === "wholesale"/);
  assert.match(marketplace, /href="\/dashboard\/marketplace\/trade"/);
  assert.match(desk, /Your contact details are not shown to suppliers/);
});


test("trade notifications rely on recipient RLS without querying the private recipient id", () => {
  const start = desk.indexOf('supabase.from("network_notifications")');
  const end = desk.indexOf(".limit(12)", start);
  const query = start >= 0 && end >= 0 ? desk.slice(start, end + ".limit(12)".length) : "";
  assert.ok(query, "notification query is present");
  assert.ok(query.includes('.select("id,event_type,title,message,read_at,created_at")'));
  assert.ok(query.includes('.order("created_at", { ascending: false })'));
  assert.equal(query.includes('.eq("recipient_user_id"'), false);
});
