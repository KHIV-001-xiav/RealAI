import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CustomerForm } from "@/components/customer-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Customers | XiAV",
  description: "Manage customer records in your XiAV business workspace."
};

export default async function CustomersPage() {
  if (!isSupabaseConfigured()) redirect("/");

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) redirect("/login");
  if (!membership.workspace) redirect("/onboarding");

  const supabase = await createClient();
  const { data: customers, error } = await supabase
    .from("customers")
    .select("id, name, phone, email, notes, created_at")
    .eq("organisation_id", membership.workspace.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const canAddCustomers = ["owner", "admin", "manager", "staff"].includes(membership.workspace.role);

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      workspaceSubtitle={`${membership.workspace.base_currency} · ${membership.workspace.role}`}
      isPreview={false}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">BUSINESS RECORDS · CUSTOMERS</p>
          <h1>Customers</h1>
          <p className="page-subtitle">Keep customer contacts and account notes together in your business workspace.</p>
        </div>
        <span className="status-badge status-foundation">Connected module</span>
      </div>

      <div className="customer-layout">
        <section className="panel customer-list-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">YOUR WORKSPACE</p><h2>Customer directory</h2></div>
            <span className="customer-count">{customers?.length ?? 0} shown</span>
          </div>
          {error ? (
            <div className="auth-setup" role="alert">
              Customer records could not be loaded. Confirm that the reviewed XiAV schema is installed in the development database.
            </div>
          ) : customers && customers.length > 0 ? (
            <div className="customer-table-wrap">
              <table className="customer-table">
                <thead><tr><th>NAME</th><th>PHONE</th><th>EMAIL</th><th>ADDED</th></tr></thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td><strong>{customer.name}</strong>{customer.notes ? <small>{customer.notes}</small> : null}</td>
                      <td>{customer.phone || "—"}</td>
                      <td>{customer.email || "—"}</td>
                      <td>{new Date(customer.created_at).toLocaleDateString("en-UG", { day: "2-digit", month: "short", year: "numeric" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="customer-limit-note">Showing the latest 100 customer records.</p>
            </div>
          ) : (
            <div className="customer-empty">
              <span className="customer-empty-icon">◎</span>
              <h3>Your customer directory is ready.</h3>
              <p>Add your first customer. Their record will be stored in this business workspace, protected by organisation-level access policies.</p>
              <Link className="text-link" href="#add-customer">Add your first customer ↓</Link>
            </div>
          )}
        </section>

        <section className="panel customer-create-panel" id="add-customer">
          <div className="panel-heading"><div><p className="eyebrow">NEW RECORD</p><h2>Add a customer</h2></div></div>
          {canAddCustomers ? (
            <CustomerForm />
          ) : (
            <div className="auth-setup" role="status">
              Your current workspace role is read-only for customer creation. Ask an owner, admin, manager, or staff member to add this record.
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
