import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Workspace | XiAV",
  description: "Your XiAV business workspace."
};

export default async function WorkspacePage() {
  if (!isSupabaseConfigured()) redirect("/");

  const result = await getActiveWorkspace();
  if (!result.authenticated) redirect("/login");
  if (result.error) {
    return (
      <main className="auth-page">
        <section className="auth-card auth-panel">
          <p className="eyebrow">WORKSPACE CONNECTION</p>
          <h1>Your workspace service is not ready.</h1>
          <p>Check that the XiAV development database is active and its reviewed schema has been installed. No sample figures are being presented as live business data.</p>
          <Link href="/login" className="button button-primary">Return to sign in</Link>
        </section>
      </main>
    );
  }
  if (!result.workspace) redirect("/onboarding");

  const workspace = result.workspace;

  return (
    <AppShell
      workspaceName={workspace.name}
      workspaceSubtitle={`${workspace.base_currency} · ${workspace.role}`}
      isPreview={false}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR BUSINESS WORKSPACE</p>
          <h1>Welcome to {workspace.name}.</h1>
          <p className="page-subtitle">Your XiAV workspace has been created. This is the starting point for your business operations.</p>
        </div>
        <span className="status-badge status-foundation">Workspace created</span>
      </div>
      <section className="workspace-welcome">
        <div className="workspace-welcome-icon">X</div>
        <div>
          <p className="eyebrow">THE XIAV OPERATING SYSTEM</p>
          <h2>Your business now has a home.</h2>
          <p>Next, we will add your customers, products, stock records and orders. These modules will appear here as their secure data workflows are completed.</p>
        </div>
      </section>
      <section className="workspace-setup-grid">
        {[
          ["01", "Customers", "Build your customer records."],
          ["02", "Products", "Create your product catalogue."],
          ["03", "Inventory", "Record opening stock and movements."],
          ["04", "Orders", "Manage customer orders and fulfilment."]
        ].map(([number, title, description]) => (
          <article className="workspace-setup-card" key={title}>
            <span>{number}</span>
            <h3>{title}</h3>
            <p>{description}</p>
            <small>Next implementation stage</small>
          </article>
        ))}
      </section>
    </AppShell>
  );
}
