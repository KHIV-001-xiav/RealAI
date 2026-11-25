import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { createCustomer } from "@/app/customers/actions";
import { getWorkspaceContext } from "@/lib/supabase/workspace";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Customers" };

type CustomersPageProps = {
  searchParams: Promise<{ created?: string; error?: string }>;
};

const columns = [
  { key: "name", label: "Customer", display: "customer" },
  { key: "business_name", label: "Business" },
  { key: "phone", label: "Phone" },
  { key: "status", label: "Status", display: "status" }
] as const;

const errorMessages: Record<string, string> = {
  details: "Check the customer details and try again.",
  email: "Enter a valid email address.",
  permission: "Your workspace role does not allow adding customers.",
  save: "XiAV could not save this customer. Please try again."
};

export default async function CustomersPage({ searchParams }: CustomersPageProps) {
  const params = await searchParams;
  const { supabase, userId, workspace } = await getWorkspaceContext();

  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  const { data, error } = await supabase
    .from("customers")
    .select("id, name, business_name, phone, email, is_active, created_at")
    .eq("organization_id", workspace.id)
    .order("created_at", { ascending: false })
    .limit(250);

  const customers = (data ?? []).map((customer) => ({
    ...customer,
    initials: customer.name.split(/\\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase(),
    status: customer.is_active ? "Active" : "Inactive",
    statusTone: customer.is_active ? "success" : "neutral"
  }));

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">RELATIONSHIP MANAGEMENT</p>
          <h1>Customers</h1>
          <p className="page-lede">Manage real customer records for {workspace.name}.</p>
        </div>
        <span className="count-chip">{customers.length} customers</span>
      </section>

      {params.created && <p className="auth-message auth-message--success" role="status">Customer saved to your workspace.</p>}
      {params.error && <p className="auth-message auth-message--error" role="alert">{errorMessages[params.error] ?? "Something went wrong. Please try again."}</p>}
      {error && <p className="auth-message auth-message--error" role="alert">Customer records could not be loaded. Refresh the page or try again.</p>}

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">ADD TO YOUR DIRECTORY</p><h2>New customer</h2></div>
          <span className="panel-kicker">SAVED TO DATABASE</span>
        </div>
        <form className="auth-form operations-form" action={createCustomer}>
          <div className="operations-form-grid">
            <div><label htmlFor="customer-name">Customer name *</label><input id="customer-name" name="name" required maxLength={160} placeholder="e.g. Sarah Namusoke" /></div>
            <div><label htmlFor="customer-business">Business name</label><input id="customer-business" name="businessName" maxLength={160} placeholder="e.g. Greenline Stores" /></div>
            <div><label htmlFor="customer-phone">Phone number</label><input id="customer-phone" name="phone" maxLength={40} inputMode="tel" placeholder="+256 ..." /></div>
            <div><label htmlFor="customer-email">Email address</label><input id="customer-email" name="email" type="email" maxLength={254} placeholder="customer@example.com" /></div>
          </div>
          <label htmlFor="customer-notes">Notes</label>
          <textarea id="customer-notes" name="notes" rows={3} maxLength={4000} placeholder="Optional details about this customer" />
          <div className="operations-form-footer"><span>Only members of this workspace can access these records.</span><button className="button button--primary" type="submit">Save customer</button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">CUSTOMER DIRECTORY</p><h2>All customers</h2></div>
          <span className="panel-kicker">LIVE RECORDS</span>
        </div>
        {customers.length > 0
          ? <DataTable rows={customers} columns={columns} rowKey="id" searchPlaceholder="Search customers..." />
          : <div className="operations-empty"><strong>No customers yet</strong><span>Add your first customer above. The record will be saved in {workspace.name}&apos;s private workspace.</span></div>}
      </section>
    </div>
  );
}
