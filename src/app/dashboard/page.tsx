import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { CommandCentre } from "@/components/command-centre";
import { DashboardOverview } from "@/components/dashboard-overview";
import { DashboardShell } from "@/components/dashboard-shell";
import { CashBookPanel } from "@/components/cash-book-panel";
import { DailySummaryCard } from "@/components/daily-summary-card";
import { FirstRunSetup } from "@/components/first-run-setup";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import { summarizeDashboard } from "@/lib/dashboard/metrics";
import { summarizeCustomerActivity } from "@/lib/crm/customer-activity";
import { buildDailySpokenSummary } from "@/lib/cash-book/daily-summary";
import { runShopHousekeeping } from "@/lib/loop/after-confirm";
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

type AgentProduct = {
  id: string;
  organization_id: string;
  name: string;
  sku: string;
  unit: string;
  workspace_name: string;
};

export default async function DashboardPage({ searchParams }: DashboardProps) {
  const params = await searchParams;

  if (!isSupabaseConfigured()) {
    return (
      <main className="setup-page">
        <div className="setup-card">
          <Image src="/xiav-app-icon.webp" alt="" width={42} height={42} unoptimized />
          <p className="eyebrow">XIAV SETUP</p>
          <h1>XiAV is not connected yet</h1>
          <p>
            The person who set up this app still needs to add the business database keys. Please try again later.
          </p>
          <Link className="button button-primary" href="/">
            Back to home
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
  let agentProducts: AgentProduct[] = [];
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

    const workspaceNameById = new Map(organizations.map((organization) => [
      organization.id,
      organization.name,
    ]));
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
    agentProducts = products.map((product) => ({
      id: product.id,
      organization_id: product.organization_id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      workspace_name: workspaceNameById.get(product.organization_id) ?? "My business",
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

  const displayName =
    profileResult.data?.display_name ||
    (email.includes("@") ? email.split("@")[0] : email);

  const todayKey = dateKeyInZone(new Date()) ?? new Date().toISOString().slice(0, 10);
  const weekStart = startOfWeekKey(todayKey);
  const currency = organizations[0]?.default_currency || "UGX";
  let cashUnavailable = false;
  let cashEntries: Array<CashBookEntry & { id: string; description: string; category: string | null }> = [];
  if (activeOrganizationIds.length > 0) {
    const cashResult = await supabase
      .from("cash_book_entries")
      .select("id,kind,amount,currency,description,category,occurred_on")
      .in("organization_id", activeOrganizationIds)
      .gte("occurred_on", weekStart)
      .order("created_at", { ascending: false })
      .limit(200);
    if (cashResult.error) cashUnavailable = true;
    else cashEntries = (cashResult.data ?? []) as typeof cashEntries;
  }

  const cashOrders = loadedOrders.map((order) => ({
    status: order.status,
    total_amount: Number(order.total_amount ?? 0),
    currency: order.currency,
    created_at: order.created_at,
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

  const spokenSummary = buildDailySpokenSummary({
    itemsSold: itemsSoldToday,
    today: todayCash,
    lowStockNames: stockComplete
      ? loadedProducts.filter((product) => product.quantity <= product.reorder_level).map((product) => product.name)
      : [],
    inactiveCustomerCount: inactiveCustomers.length,
  });

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="overview">
      <div className="dashboard-content">
          <section className="welcome-row">
            <div className="welcome-copy">
              <p className="eyebrow">TODAY</p>
              <h1>Hello, {displayName}.</h1>
              <p className="muted">
                See money in, money out and what you kept. Then check stock, customers and orders.
              </p>
            </div>
            <div className="status-pill"><i /> Your records are private</div>
          </section>

          {params.created === "1" && (
            <div className="inline-notice success-notice" role="status">
              Your business is saved. Next, add what you sell.
            </div>
          )}
          {params.issue === "workspace" && (
            <div className="inline-notice error-notice" role="alert">
              We could not save that business. Try another name.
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
                  default_currency: organization.default_currency || "UGX",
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
              <p className="eyebrow">MY BUSINESS</p>
              <h2>Your businesses</h2>
              <p className="muted">Each business keeps its own private records.</p>
            </div>
            <span className="workspace-total">
              {organizations.length} {organizations.length === 1 ? "business" : "businesses"}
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
                    {organization.country_code} · {organization.default_currency}
                  </p>
                  <p className="workspace-slug">Money is counted in {organization.default_currency}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <span className="empty-state-icon">＋</span>
              <h3>Start with your business name</h3>
              <p>
                Use the setup box above. Write the name customers know, then add your first product.
              </p>
            </div>
          )}

          <CommandCentre workspaces={organizations.map((organization) => ({ id: organization.id, name: organization.name }))} products={agentProducts} />

          <details
            className="create-workspace-details"
            open={false}
          >
            <summary>
              <span className="add-business-plus">＋</span>
              <span>
                <strong>{organizations.length > 0 ? "Add another business" : "Create your first business"}</strong>
                <small>Keep this shop’s records separate</small>
              </span>
              <span className="details-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div className="create-workspace-card">
              <div>
                <p className="eyebrow">NEW BUSINESS</p>
                <h2>Add a business</h2>
                <p className="muted">
                  You become the owner. You can add helpers later.
                </p>
              </div>
              <form action={createWorkspaceAction} className="workspace-form">
                <label className="field">
                  <span>Business name</span>
                  <input
                    name="name"
                    type="text"
                    minLength={2}
                    maxLength={120}
                    placeholder="e.g. Khiv Trading"
                    required
                  />
                </label>
                <button className="button button-primary" type="submit">
                  Save business
                </button>
              </form>
            </div>
          </details>

          {membershipResult.error && (
            <p className="muted small-note">
              XiAV could not load your business. Refresh the page and try again.
            </p>
          )}

          <p className="dashboard-footnote">
            Your business records stay private to you and the people you add.
          </p>
      </div>
    </DashboardShell>
  );
}
