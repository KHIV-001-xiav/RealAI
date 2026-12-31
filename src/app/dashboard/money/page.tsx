import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { CashBookPanel } from "@/components/cash-book-panel";
import {
  dateKeyInZone,
  startOfWeekKey,
  summarizeCashBook,
  type CashBookEntry,
  type CashBookOrder,
} from "@/lib/cash-book/totals";
import { resolveCurrency } from "@/lib/money/currency";
import { getRequestMessages } from "@/lib/i18n/server";
import { preferredPersonName } from "@/lib/profile/prefs";

export const dynamic = "force-dynamic";

export default async function MoneyPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const [profileResult, membershipResult] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("organization_members").select("organization_id, role").eq("user_id", userId),
  ]);

  const memberships = membershipResult.data ?? [];
  const organizationIds = memberships.map((item) => item.organization_id);
  const { data: organizations } = organizationIds.length
    ? await supabase.from("organizations").select("id,name,default_currency").in("id", organizationIds).eq("is_archived", false)
    : { data: [] };

  const workspaces = (organizations ?? []).map((organization) => ({
    id: organization.id,
    name: organization.name,
    default_currency: resolveCurrency(organization.default_currency),
    role: memberships.find((item) => item.organization_id === organization.id)?.role ?? "member",
  }));
  const currency = resolveCurrency(workspaces[0]?.default_currency);
  const todayKey = dateKeyInZone(new Date()) ?? new Date().toISOString().slice(0, 10);
  const weekStart = startOfWeekKey(todayKey);

  let unavailable = false;
  let entries: Array<CashBookEntry & { id: string; description: string; category: string | null }> = [];
  if (organizationIds.length) {
    for (let offset = 0; ; offset += 1000) {
      const entryResult = await supabase
        .from("cash_book_entries")
        .select("id,kind,amount,currency,description,category,occurred_on,receipt_status")
        .in("organization_id", workspaces.map((item) => item.id))
        .gte("occurred_on", weekStart)
        .order("created_at", { ascending: false })
        .range(offset, offset + 999);
      if (entryResult.error) {
        unavailable = true;
        entries = [];
        break;
      }
      const rows = entryResult.data ?? [];
      entries.push(...rows as typeof entries);
      if (rows.length < 1000) break;
    }
  }

  const { data: orderRows } = workspaces.length
    ? await supabase
        .from("orders")
        .select("id,status,payment_status,total_amount,currency,created_at")
        .in("organization_id", workspaces.map((item) => item.id))
        .order("created_at", { ascending: false })
        .limit(500)
    : { data: [] };

  const paidOrderIds = (orderRows ?? [])
    .filter((order) => order.payment_status === "paid")
    .map((order) => order.id);
  const receiptLookup = paidOrderIds.length
    ? await supabase.from("cash_book_entries").select("order_id").in("order_id", paidOrderIds)
    : { data: [], error: null };
  if (receiptLookup.error) unavailable = true;
  const linkedReceiptOrderIds = new Set((receiptLookup.data ?? []).map((row) => row.order_id));
  const orders = ((orderRows ?? []) as Array<CashBookOrder & { id: string }>).map((order) => ({
    id: order.id,
    status: order.status,
    payment_status: order.payment_status,
    total_amount: Number(order.total_amount ?? 0),
    currency: order.currency,
    created_at: order.created_at,
    // Fail closed: if link lookup fails, use recorded receipts only rather than
    // risking a second order-total count on top of a cash-book entry.
    has_cash_book_entry: receiptLookup.error ? order.payment_status === "paid" : linkedReceiptOrderIds.has(order.id),
  }));

  const today = summarizeCashBook({ entries, orders, currency, startKey: todayKey, endKey: todayKey });
  const week = summarizeCashBook({ entries, orders, currency, startKey: weekStart, endKey: todayKey });
  const displayName = preferredPersonName(profileResult.data?.display_name, email);
  const { messages } = await getRequestMessages();

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="money">
      <section className="module-page">
        <div className="module-page-heading">
          <div>
            <p className="eyebrow">{messages.cash.eyebrow}</p>
            <h1>{messages.cash.title}</h1>
            <p className="muted">{messages.cash.help}</p>
          </div>
        </div>
        {workspaces.length === 0 ? (
          <div className="module-empty">
            <h2>{messages.cash.addBusiness}</h2>
            <p>{messages.cash.addBusinessHelp}</p>
          </div>
        ) : (
          <CashBookPanel workspaces={workspaces} today={today} week={week} entries={entries} unavailable={unavailable} />
        )}
      </section>
    </DashboardShell>
  );
}
