import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { customers } from "@/lib/demo-data";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Customers" };

const columns = [
  { key: "name", label: "Customer", render: (row: (typeof customers)[number]) => <div className="customer-cell"><span className="customer-avatar">{row.initials}</span><span><strong>{row.name}</strong><small>{row.email}</small></span></div> },
  { key: "segment", label: "Segment" },
  { key: "orders", label: "Orders" },
  { key: "spend", label: "Total spend", render: (row: (typeof customers)[number]) => <span className="table-amount">{formatCurrency(row.spend)}</span> },
  { key: "lastOrder", label: "Last order" }
] as const;

export default function CustomersPage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">RELATIONSHIP MANAGEMENT</p><h1>Customers</h1><p className="page-lede">Keep customer details and buying history in one organised place.</p></div><span className="count-chip">{customers.length} sample records</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Preview only — customer details shown here are fictional sample records.</span></div>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">CUSTOMER DIRECTORY</p><h2>All customers</h2></div><span className="panel-kicker">SAMPLE DATA</span></div><DataTable rows={customers} columns={columns} rowKey={(row) => row.id} searchPlaceholder="Search customer name or email..." /></section>
    </div>
  );
}
