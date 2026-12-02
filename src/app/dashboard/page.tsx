import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { signOutAction } from "@/app/auth/actions";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { CommandCentre } from "@/components/command-centre";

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
      .order("created_at", { ascending: true }),
  ]);

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((item) => item.organization_id);
  let organizations: Organization[] = [];

  if (organizationIds.length > 0) {
    const { data } = await supabase
      .from("organizations")
      .select("id, name, slug, country_code, default_currency")
      .in("id", organizationIds);

    organizations = (data ?? []) as Organization[];
  }

  let agentProducts: AgentProduct[] = [];

  if (organizationIds.length > 0) {
    const { data: productRows } = await supabase
      .from("products")
      .select("id, organization_id, name, sku, unit")
      .in("organization_id", organizationIds)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(250);

    const workspaceNameById = new Map(organizations.map((organization) => [organization.id, organization.name]));
    agentProducts = (productRows ?? []).map((product) => ({
      ...product,
      workspace_name: workspaceNameById.get(product.organization_id) ?? "Business workspace",
    }));
  }

  const roleByOrganization = new Map(
    memberships.map((membership) => [membership.organization_id, membership.role]),
  );

  const displayName =
    profileResult.data?.display_name ||
    (email.includes("@") ? email.split("@")[0] : email);

  return (
    <main className="dashboard-layout">
      <aside className="sidebar">
        <Link className="brand-lockup dashboard-brand-lockup" href="/" aria-label="XiAV home">
          <Image
            src="/xiav-primary-logo.webp"
            alt="XiAV — Intelligence, Innovation, Impact. Africa and beyond."
            width={164}
            height={78}
            priority
            unoptimized
            className="dashboard-brand-image"
          />
        </Link>

        <div className="sidebar-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <span className="nav-link nav-link-active" aria-current="page">
            <span className="nav-symbol">◫</span> Overview
          </span>
          <span className="nav-link nav-link-muted">
            <span className="nav-symbol">▤</span> Customers
            <small>Coming next</small>
          </span>
          <span className="nav-link nav-link-muted">
            <span className="nav-symbol">▦</span> Inventory
            <small>Coming next</small>
          </span>
          <span className="nav-link nav-link-muted">
            <span className="nav-symbol">↗</span> Orders
            <small>Coming next</small>
          </span>
          <span className="nav-link nav-link-muted">
            <span className="nav-symbol">◇</span> AI team
            <small>Building</small>
          </span>
          <span className="nav-link nav-link-muted">
            <span className="nav-symbol">◷</span> Approvals
            <small>Coming next</small>
          </span>
        </nav>

        <div className="sidebar-bottom">
          <span className="secure-indicator"><i /> Secure workspace</span>
          <span className="sidebar-email">{email}</span>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-heading">
            <p className="eyebrow">YOUR COMMAND CENTRE</p>
            <p className="topbar-subtitle">Business operations, in one place.</p>
          </div>
          <div className="topbar-account-actions">
            <div className="account-chip">
              <span className="account-avatar">
                {displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="account-name">{displayName}</span>
            </div>
            <form action={signOutAction}>
              <button className="topbar-signout" type="submit">Sign out</button>
            </form>
          </div>
        </header>

        <div className="dashboard-content">
          <section className="welcome-row">
            <div className="welcome-copy">
              <p className="eyebrow">XIAV WORKSPACE</p>
              <h1>Good to have you here, {displayName}.</h1>
              <p className="muted">
                Your business command centre is taking shape. Meet the tools
                XiAV is building to help you run the work.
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

          <CommandCentre workspaces={organizations.map((organization) => ({ id: organization.id, name: organization.name }))} products={agentProducts} />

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
            XiAV is being built in stages. Your secure workspace is active;
            live business modules and AI agent actions are being connected next.
          </p>
        </div>
      </section>
    </main>
  );
}
