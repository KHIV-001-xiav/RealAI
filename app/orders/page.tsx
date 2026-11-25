import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { orders } from "@/lib/demo-data";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };

const columns = [
  { key: "reference", label: "Order reference" },
  { key: "customer", label: "Customer" },
  { key: "date", label: "Date received" },
  { key: "channel", label: "Channel" },
  { key: "total", label: "Total", render: (row: (typeof orders)[number]) => <span className="table-amount">{formatCurrency(row.total)}</span> },
  { key: "status", label: "Status", render: (row: (typeof orders)[number]) => <span className={`status-badge status-badge--${row.statusTone}`}><span className="status-dot" />{row.status}</span> }
] as const;

export default function OrdersPage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">CORE OPERATIONS</p><h1>Orders</h1><p className="page-lede">Track requests, fulfilment and the next action for every order.</p></div><span className="count-chip">{orders.length} sample records</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Preview only — order creation and persistence will be added with the secured data layer.</span></div>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">ORDER REGISTER</p><h2>All orders</h2></div><span className="panel-kicker">SAMPLE DATA</span></div><DataTable rows={orders} columns={columns} rowKey={(row) => row.reference} searchPlaceholder="Search order, customer or channel..." /></section>
    </div>
  );
}
