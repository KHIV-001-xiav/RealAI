import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { DashboardOverview } from "@/components/dashboard-overview";
import { DashboardShell } from "@/components/dashboard-shell";
import { CashBookPanel } from "@/components/cash-book-panel";
import { DailySummaryCard } from "@/components/daily-summary-card";
import { FirstRunSetup } from "@/components/first-run-setup";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import { summarizeDashboard } from "@/lib/dashboard/metrics";
import { summarizeCustomerActivity } from "@/lib/crm/customer-activity";
import { buildDailySpokenSummary } from "@/lib/cash-book/daily-summary";
import { getRequestMessages } from "@/lib/i18n/server";
import { resolveCurrency } from "@/lib/money/currency";
import { runShopHousekeeping } from "@/lib/loop/after-confirm";
import { preferredPersonName } from "@/lib/profile/prefs";
import {
  dateKeyInZone,
  startOfWeekKey,
  summarizeCashBook,
  type CashBookEntry,
} from "@/lib/cash-book/totals";

type DashboardProps = {
  searchParams: Promise<{ issue?: string; created?: string }>;
};

type Membership = {
  organization_id: string;
  role: string;
};

type Organization = {
  id: string;
  name: string;
  slug: string;
  country_code: string;
  default_currency: string;
};

export default async function TodayPage({ searchParams }: DashboardProps) {
  const params = await searchParams;

  if (!isSupabaseConfigured()) {
    const { messages } = await getRequestMessages();
    return (
      <main className="setup-page">
        <div className="setup-card">
          <Image src="/xiav-app-icon.webp" alt="" width={42} height={42} unoptimized />
          <p className="eyebrow">{messages.home.setupEyebrow}</p>
          <h1>{messages.home.notConnected}</h1>
          <p>{messages.home.notConnectedHelp}</p>
          <Link className="button button-primary" href="/">
            {messages.home.backToHome}
          </Link>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (claimsError || !claims?.sub) {
    redirect("/login");
  }

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";

  const [profileResult, membershipResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("organization_members")
      .select("organization_id, role")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((item) => item.organization_id);
  let organizations: Organization[] = [];

  if (organizationIds.length > 0) {
    const { data } = await supabase
      .from("organizations")
      .select("id, name, slug, country_code, default_currency")
      .in("id", organizationIds)
      .eq("is_archived", false);

    organizations = (data ?? []) as Organization[];
  }

  const activeOrganizationIds = organizations.map((organization) => organization.id);
  if (activeOrganizationIds.length > 0) {
    await runShopHousekeeping(supabase, activeOrganizationIds).catch(() => undefined);
  }
  let needsYou: Array<{ title: string; detail: string; href: string }> = [];
  let xiavDid: Array<{ title: string; detail: string; when: string }> = [];
  if (activeOrganizationIds.length > 0) {
    const activityResult = await supabase
      .from("shop_activity")
      .select("kind,title,detail,href,created_at")
      .in("organization_id", activeOrganizationIds)
      .order("created_at", { ascending: false })
      .limit(20);
    for (const row of activityResult.data ?? []) {
      if (row.kind === "needs_you" && needsYou.length < 6) {
        needsYou.push({
          title: row.title,
          detail: row.detail || "Open this to finish it.",
          href: row.href || "/dashboard",
        });
      }
      if (row.kind === "xiav_did" && xiavDid.length < 6) {
        xiavDid.push({
          title: row.title,
          detail: row.detail || "XiAV finished this step.",
          when: new Date(row.created_at).toLocaleString("en-UG"),
        });
      }
    }
  }
  let loadFailed = false;
  let stockComplete = true;
  let pendingApprovals = 0;
  let metrics = summarizeDashboard({
    orders: [],
    products: [],
    customers: [],
    stockComplete: true,
  });
  const alerts: Array<{ title: string; detail: string; href: string }> = [];
  const activity: Array<{ title: string; detail: string; when: string }> = [];
  let loadedOrders: Array<{
    id: string;
    order_number: string;
    customer_id: string | null;
    status: string;
    payment_status: string;
    total_amount: number;
    currency: string;
    created_at: string;
  }> = [];
  let loadedCustomers: Array<{ id: string; name: string; is_active: boolean; created_at: string }> = [];
  let loadedProducts: Array<{ name: string; quantity: number; reorder_level: number; unit: string }> = [];

  if (activeOrganizationIds.length > 0) {
    const [productResult, customerResult, orderResult, stockSnapshot, approvalResult] = await Promise.all([
      supabase
        .from("products")
        .select("id, organization_id, name, sku, unit, reorder_level, created_at")
        .in("organization_id", activeOrganizationIds)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .limit(500),
      supabase
        .from("customers")
        .select("id, name, is_active, created_at")
        .in("organization_id", activeOrganizationIds)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("orders")
        .select("id, order_number, customer_id, status, payment_status, total_amount, currency, created_at")
        .in("organization_id", activeOrganizationIds)
        .order("created_at", { ascending: false })
        .limit(500),
      loadStockQuantities({ supabase, organizationIds: activeOrganizationIds }).catch(() => ({
        quantities: new Map<string, number>(),
        complete: false,
        movementCount: 0,
      })),
      supabase
        .from("approval_requests")
        .select("id", { count: "exact", head: true })
        .in("organization_id", activeOrganizationIds)
        .eq("status", "pending"),
    ]);

    loadFailed = Boolean(productResult.error || customerResult.error || orderResult.error);
    stockComplete = stockSnapshot.complete;
    pendingApprovals = approvalResult.error ? 0 : (approvalResult.count ?? 0);
    loadedOrders = (orderResult.data ?? []) as typeof loadedOrders;
    loadedCustomers = (customerResult.data ?? []) as typeof loadedCustomers;

    const products = (productResult.data ?? []).map((product) => ({
      ...product,
      quantity: stockSnapshot.quantities.get(product.id) ?? 0,
    }));
    loadedProducts = products.map((product) => ({
      name: product.name,
      quantity: product.quantity,
      reorder_level: Number(product.reorder_level ?? 0),
      unit: product.unit,
    }));
    metrics = summarizeDashboard({
      orders: (orderResult.data ?? []).map((order) => ({
        status: order.status,
        payment_status: order.payment_status,
        total_amount: Number(order.total_amount ?? 0),
        currency: order.currency,
        created_at: order.created_at,
      })),
      products: products.map((product) => ({
        quantity: product.quantity,
        reorder_level: Number(product.reorder_level ?? 0),
      })),
      customers: (customerResult.data ?? []).map((customer) => ({
        id: customer.id,
        is_active: customer.is_active !== false,
      })),
      stockComplete,
    });

    if (stockComplete) {
      for (const product of products.filter((item) => item.quantity <= Number(item.reorder_level ?? 0)).slice(0, 4)) {
        alerts.push({
          title: product.name + " is running low",
          detail: "Only " + product.quantity + " " + product.unit + " left. Tap to open My stock.",
          href: "/dashboard/inventory",
        });
      }
    }
    if (metrics.unpaidOrderCount > 0) {
      alerts.push({
        title: metrics.unpaidOrderCount + " order" + (metrics.unpaidOrderCount === 1 ? "" : "s") + " still waiting for payment",
        detail: "Mark paid only after the money has actually arrived.",
        href: "/dashboard/orders",
      });
    }
    if (pendingApprovals > 0) {
      alerts.push({
        title: pendingApprovals + " change" + (pendingApprovals === 1 ? "" : "s") + " waiting for your OK",
        detail: "XiAV will not change records until you decide.",
        href: "/dashboard/approvals",
      });
    }

    for (const order of (orderResult.data ?? []).slice(0, 4)) {
      activity.push({
        title: order.order_number,
        detail: order.status + " · " + order.payment_status,
        when: new Date(order.created_at).toLocaleString("en-UG"),
      });
    }
    for (const customer of (customerResult.data ?? []).slice(0, 2)) {
      activity.push({
        title: customer.name,
        detail: "Customer",
        when: new Date(customer.created_at).toLocaleString("en-UG"),
      });
    }
  }

  const roleByOrganization = new Map(
    memberships.map((membership) => [membership.organization_id, membership.role]),
  );

  const displayName = preferredPersonName(profileResult.data?.display_name, email);

  const todayKey = dateKeyInZone(new Date()) ?? new Date().toISOString().slice(0, 10);
  const weekStart = startOfWeekKey(todayKey);
  const currency = resolveCurrency(organizations[0]?.default_currency);
  let cashUnavailable = false;
  let cashEntries: Array<CashBookEntry & { id: string; description: string; category: string | null }> = [];
  if (activeOrganizationIds.length > 0) {
    for (let offset = 0; ; offset += 1000) {
      const cashResult = await supabase
        .from("cash_book_entries")
        .select("id,kind,amount,currency,description,category,occurred_on,receipt_status")
        .in("organization_id", activeOrganizationIds)
        .gte("occurred_on", weekStart)
        .order("created_at", { ascending: false })
        .range(offset, offset + 999);
      if (cashResult.error) {
        cashUnavailable = true;
        cashEntries = [];
        break;
      }
      const rows = cashResult.data ?? [];
      cashEntries.push(...rows as typeof cashEntries);
      if (rows.length < 1000) break;
    }
  }

  const paidOrderIds = loadedOrders
    .filter((order) => order.payment_status === "paid")
    .map((order) => order.id);
  const receiptLookup = paidOrderIds.length
    ? await supabase.from("cash_book_entries").select("order_id").in("order_id", paidOrderIds)
    : { data: [], error: null };
  if (receiptLookup.error) cashUnavailable = true;
  const linkedReceiptOrderIds = new Set((receiptLookup.data ?? []).map((row) => row.order_id));
  const cashOrders = loadedOrders.map((order) => ({
    id: order.id,
    status: order.status,
    payment_status: order.payment_status,
    total_amount: Number(order.total_amount ?? 0),
    currency: order.currency,
    created_at: order.created_at,
    has_cash_book_entry: receiptLookup.error ? order.payment_status === "paid" : linkedReceiptOrderIds.has(order.id),
  }));

  const todayCash = summarizeCashBook({
    entries: cashEntries,
    orders: cashOrders,
    currency,
    startKey: todayKey,
    endKey: todayKey,
  });
  const weekCash = summarizeCashBook({
    entries: cashEntries,
    orders: cashOrders,
    currency,
    startKey: weekStart,
    endKey: todayKey,
  });

  let itemsSoldToday = 0;
  if (activeOrganizationIds.length > 0) {
    const confirmedTodayIds = loadedOrders
      .filter((order) => ["confirmed", "processing", "fulfilled"].includes(order.status) && dateKeyInZone(order.created_at) === todayKey)
      .map((order) => order.id);
    if (confirmedTodayIds.length > 0) {
      const { data: itemRows } = await supabase
        .from("order_items")
        .select("quantity")
        .in("organization_id", activeOrganizationIds)
        .in("order_id", confirmedTodayIds);
      itemsSoldToday = (itemRows ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
    }
  }

  const inactiveCustomers = loadedCustomers.filter((customer) =>
    customer.is_active !== false &&
    summarizeCustomerActivity(customer.id, loadedOrders).inactiveCustomer,
  );
  if (inactiveCustomers.length > 0) {
    alerts.push({
      title: inactiveCustomers.length + " customer" + (inactiveCustomers.length === 1 ? " has" : "s have") + " not bought in a while",
      detail: "Open Customers and send a friendly follow-up when you are ready. XiAV does not message anyone for you.",
      href: "/dashboard/customers",
    });
  }

  const { locale, messages } = await getRequestMessages();
  const spokenSummary = buildDailySpokenSummary({
    itemsSold: itemsSoldToday,
    today: todayCash,
    lowStockNames: stockComplete
      ? loadedProducts.filter((product) => product.quantity <= product.reorder_level).map((product) => product.name)
      : [],
    inactiveCustomerCount: inactiveCustomers.length,
    locale,
    copy: messages.today,
  });

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="today">
      <div className="dashboard-content">
          <section className="welcome-row">
            <div className="welcome-copy">
              <p className="eyebrow">{messages.today.eyebrow}</p>
              <h1>{messages.today.hello.replace("{name}", displayName)}</h1>
              <p className="muted">{messages.today.help}</p>
            </div>
            <div className="status-pill"><i /> {messages.today.private}</div>
          </section>

          {params.created === "1" && (
            <div className="inline-notice success-notice" role="status">
              {messages.home.businessSaved}
            </div>
          )}
          {params.issue === "workspace" && (
            <div className="inline-notice error-notice" role="alert">
              {messages.home.businessSaveFailed}
            </div>
          )}

          <FirstRunSetup
            hasBusiness={organizations.length > 0}
            hasProduct={loadedProducts.length > 0}
            workspaceId={organizations[0]?.id ?? ""}
          />

          {organizations.length > 0 && (
            <>
              <DailySummaryCard spokenSummary={spokenSummary} />
              <CashBookPanel
                workspaces={organizations.map((organization) => ({
                  id: organization.id,
                  name: organization.name,
                  default_currency: resolveCurrency(organization.default_currency),
                  role: roleByOrganization.get(organization.id) || "member",
                }))}
                today={todayCash}
                week={weekCash}
                entries={cashEntries}
                unavailable={cashUnavailable}
              />
            </>
          )}

          <DashboardOverview
            metrics={metrics}
            stockComplete={stockComplete}
            loadFailed={loadFailed}
            alerts={alerts}
            activity={activity}
            pendingApprovals={pendingApprovals}
            hasWorkspace={organizations.length > 0}
            needsYou={needsYou}
            xiavDid={xiavDid}
          />

          <section className="section-heading">
            <div>
              <p className="eyebrow">{messages.today.myBusiness}</p>
              <h2>{messages.today.yourBusinesses}</h2>
              <p className="muted">{messages.today.eachPrivate}</p>
            </div>
            <span className="workspace-total">
              {organizations.length} {organizations.length === 1 ? messages.today.businessOne : messages.today.businessMany}
            </span>
          </section>

          {organizations.length > 0 ? (
            <div className="workspace-grid">
              {organizations.map((organization) => (
                <article className="workspace-card" key={organization.id}>
                  <div className="workspace-card-top">
                    <span className="workspace-icon"><Image src="/xiav-app-icon.webp" alt="" width={34} height={34} unoptimized /></span>
                    <span className="role-chip">
                      {roleByOrganization.get(organization.id) || "member"}
                    </span>
                  </div>
                  <h3>{organization.name}</h3>
                  <p className="workspace-meta">
                    {organization.country_code} · {resolveCurrency(organization.default_currency)}
                  </p>
                  <p className="workspace-slug">{messages.today.moneyCounted.replace("{currency}", resolveCurrency(organization.default_currency))}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <span className="empty-state-icon">＋</span>
              <h3>{messages.today.startName}</h3>
              <p>{messages.today.startHelp}</p>
            </div>
          )}

          <details
            className="create-workspace-details"
            open={false}
          >
            <summary>
              <span className="add-business-plus">＋</span>
              <span>
                <strong>{organizations.length > 0 ? messages.today.addAnother : messages.today.createFirst}</strong>
                <small>{messages.today.keepSeparate}</small>
              </span>
              <span className="details-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div className="create-workspace-card">
              <div>
                <p className="eyebrow">{messages.today.newBusiness}</p>
                <h2>{messages.today.addBusiness}</h2>
                <p className="muted">{messages.today.youOwner}</p>
              </div>
              <form action={createWorkspaceAction} className="workspace-form">
                <label className="field">
                  <span>{messages.today.businessName}</span>
                  <input
                    name="name"
                    type="text"
                    minLength={2}
                    maxLength={120}
                    placeholder={messages.today.namePlaceholder}
                    required
                  />
                </label>
                <button className="button button-primary" type="submit">
                  {messages.today.saveBusiness}
                </button>
              </form>
            </div>
          </details>

          {membershipResult.error && (
            <p className="muted small-note">
              {messages.home.loadBusinessFailed}
            </p>
          )}

          <p className="dashboard-footnote">
            {messages.today.footnote}
          </p>
      </div>
    </DashboardShell>
  );
}
