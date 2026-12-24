import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { CommandCentre } from "@/components/command-centre";
import { DashboardOverview } from "@/components/dashboard-overview";
import { DashboardShell } from "@/components/dashboard-shell";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import { summarizeDashboard } from "@/lib/dashboard/metrics";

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
          <h1>Connect your Supabase project</h1>
          <p>
            Add the project URL and publishable key to your deployment
            environment. The exact steps are in <code>docs/DEVELOPMENT.md</code>.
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
        .select("id, order_number, status, payment_status, total_amount, currency, created_at")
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

    const workspaceNameById = new Map(organizations.map((organization) => [
      organization.id,
      `${organization.name} · ${organization.default_currency} · ${organization.slug}`,
    ]));
    const products = (productResult.data ?? []).map((product) => ({
      ...product,
      quantity: stockSnapshot.quantities.get(product.id) ?? 0,
    }));
    agentProducts = products.map((product) => ({
      id: product.id,
      organization_id: product.organization_id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      workspace_name: workspaceNameById.get(product.organization_id) ?? "Business workspace",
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
          title: product.name + " is low on stock",
          detail: product.quantity + " " + product.unit + " on hand",
          href: "/dashboard/inventory",
        });
      }
    }
    if (metrics.unpaidOrderCount > 0) {
      alerts.push({
        title: metrics.unpaidOrderCount + " unpaid order" + (metrics.unpaidOrderCount === 1 ? "" : "s"),
        detail: "Record payment only after money has actually been received.",
        href: "/dashboard/orders",
      });
    }
    if (pendingApprovals > 0) {
      alerts.push({
        title: pendingApprovals + " action" + (pendingApprovals === 1 ? "" : "s") + " waiting for approval",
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
        detail: "Customer record",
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

  return (
    <DashboardShell email={email} displayName={displayName} activeSection="overview">
      <div className="dashboard-content">
          <section className="welcome-row">
            <div className="welcome-copy">
              <p className="eyebrow">XIAV WORKSPACE</p>
              <h1>Good to have you here, {displayName}.</h1>
              <p className="muted">
                Your customers, inventory, orders and AI workforce now have dedicated workspaces. Choose a module from the navigation to get to work.
              </p>
            </div>
            <div className="status-pill"><i /> Account secured</div>
          </section>

          {params.created === "1" && (
            <div className="inline-notice success-notice" role="status">
              Your business workspace has been created successfully.
            </div>
          )}
          {params.issue === "workspace" && (
            <div className="inline-notice error-notice" role="alert">
              We could not create that workspace. Try another business name.
            </div>
          )}

          <DashboardOverview
            metrics={metrics}
            stockComplete={stockComplete}
            loadFailed={loadFailed}
            alerts={alerts}
            activity={activity}
            pendingApprovals={pendingApprovals}
            hasWorkspace={organizations.length > 0}
          />

          <section className="section-heading">
            <div>
              <p className="eyebrow">BUSINESS WORKSPACES</p>
              <h2>Your businesses</h2>
              <p className="muted">Each business has its own private workspace.</p>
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
                  <p className="workspace-slug">{organization.slug}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <span className="empty-state-icon">＋</span>
              <h3>Your first business starts here</h3>
              <p>
                Create a workspace to keep your business records organised and
                separate from every other business on XiAV.
              </p>
            </div>
          )}

          <CommandCentre workspaces={organizations.map((organization) => ({ id: organization.id, name: `${organization.name} · ${organization.default_currency} · ${organization.slug}` }))} products={agentProducts} />

          <details
            className="create-workspace-details"
            open={organizations.length === 0}
          >
            <summary>
              <span className="add-business-plus">＋</span>
              <span>
                <strong>{organizations.length > 0 ? "Add another business" : "Create your first business"}</strong>
                <small>Set up a separate private workspace</small>
              </span>
              <span className="details-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div className="create-workspace-card">
              <div>
                <p className="eyebrow">NEW BUSINESS</p>
                <h2>Create a workspace</h2>
                <p className="muted">
                  Your account becomes the owner. You can add team members later.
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
                  Create workspace
                </button>
              </form>
            </div>
          </details>

          {membershipResult.error && (
            <p className="muted small-note">
              Workspace data could not be loaded. Refresh the page or check the
              Supabase connection.
            </p>
          )}

          <p className="dashboard-footnote">
            Your private business workspaces are protected by organisation-level access rules.
          </p>
      </div>
    </DashboardShell>
  );
}
