import Link from "next/link";
import { Icon } from "@/components/icon";
import { DataTable } from "@/components/data-table";
import { inventory, orders } from "@/lib/demo-data";
import { formatCurrency } from "@/lib/format";

const recentOrders = orders.slice(0, 5);
const orderColumns = [
  { key: "reference", label: "Order" },
  { key: "customer", label: "Customer" },
  { key: "date", label: "Date" },
  { key: "total", label: "Amount", render: (row: (typeof recentOrders)[number]) => <span className="table-amount">{formatCurrency(row.total)}</span> },
  { key: "status", label: "Status", render: (row: (typeof recentOrders)[number]) => <span className={`status-badge status-badge--${row.statusTone}`}><span className="status-dot" />{row.status}</span> }
] as const;

const stockWatch = inventory.filter((item) => item.stock <= item.reorderAt);

export default function DashboardPage() {
  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div><p className="eyebrow">WEDNESDAY, 25 NOVEMBER 2026</p><h1>Your business, <span>in view.</span></h1><p className="page-lede">A clearer picture of what is happening across your operations.</p></div>
        <Link className="button button--primary" href="/orders"><Icon name="shopping-bag" size={15} />View orders</Link>
      </section>

      <div className="demo-notice"><Icon name="info" size={16} /><span><strong>Preview workspace.</strong> All figures and records below are sample data, not connected to a real business.</span></div>

      <section className="metrics-grid" aria-label="Business summary">
        <article className="metric-card"><div className="metric-topline"><span className="metric-label">Sales this month</span><span className="metric-icon metric-icon--blue"><Icon name="chart" size={17} /></span></div><p className="metric-value">{formatCurrency(12480000)}</p><p className="metric-foot"><span className="metric-positive"><Icon name="trend-up" size={12} /> 8.4%</span><span>vs. previous month</span></p></article>
        <article className="metric-card"><div className="metric-topline"><span className="metric-label">Open orders</span><span className="metric-icon metric-icon--violet"><Icon name="package" size={17} /></span></div><p className="metric-value">28</p><p className="metric-foot"><span className="metric-muted">6 need attention</span></p></article>
        <article className="metric-card"><div className="metric-topline"><span className="metric-label">Low-stock items</span><span className="metric-icon metric-icon--amber"><Icon name="layers" size={17} /></span></div><p className="metric-value">{stockWatch.length.toString().padStart(2,"0")}</p><p className="metric-foot"><span className="metric-warning">Reorder review needed</span></p></article>
        <article className="metric-card"><div className="metric-topline"><span className="metric-label">Active customers</span><span className="metric-icon metric-icon--green"><Icon name="users" size={17} /></span></div><p className="metric-value">146</p><p className="metric-foot"><span className="metric-positive"><Icon name="trend-up" size={12} /> 12 new</span><span>this month</span></p></article>
      </section>

      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-heading"><div><p className="eyebrow">CORE OPERATIONS</p><h2>Recent orders</h2></div><Link className="text-link" href="/orders">All orders <Icon name="arrow-up-right" size={14} /></Link></div>
          <DataTable rows={recentOrders} columns={orderColumns} rowKey={(row) => row.reference} compact />
        </article>
        <aside className="panel insight-panel">
          <div className="insight-orb"><Icon name="sparkles" size={21} /></div>
          <p className="eyebrow">XIAV INTELLIGENCE</p><h2>See the signal.<br /><span>Act with confidence.</span></h2>
          <p className="insight-copy">The assistant will turn authorised business records into clear answers and recommended next steps.</p>
          <div className="insight-divider" />
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>Read-only business insights come first.</span></div>
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>People approve important actions.</span></div>
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>Approved changes remain traceable.</span></div>
          <Link className="insight-link" href="/workers">Explore AI workers <Icon name="arrow-right" size={14} /></Link>
        </aside>
      </section>

      <section className="bottom-grid">
        <article className="panel"><div className="panel-heading"><div><p className="eyebrow">INVENTORY CONTROL</p><h2>Items to review</h2></div><Link className="text-link" href="/inventory">View inventory <Icon name="arrow-up-right" size={14} /></Link></div>
          <div className="stock-list">{stockWatch.map((item) => <div className="stock-row" key={item.sku}><div className="product-avatar">{item.initials}</div><div className="stock-product"><strong>{item.name}</strong><span>{item.sku} · Reorder at {item.reorderAt}</span></div><div className="stock-count"><strong>{item.stock}</strong><span>in stock</span></div><span className="status-badge status-badge--warning">Low stock</span></div>)}</div>
        </article>
        <article className="panel"><div className="panel-heading"><div><p className="eyebrow">WORKSPACE PULSE</p><h2>Recent activity</h2></div><span className="panel-kicker">SAMPLE</span></div>
          <div className="activity-list">
            <div className="activity-item"><span className="activity-icon activity-icon--blue"><Icon name="shopping-bag" size={14} /></span><div><strong>New order received</strong><span>Order #OR-1048 · 12 minutes ago</span></div></div>
            <div className="activity-item"><span className="activity-icon activity-icon--green"><Icon name="user-plus" size={14} /></span><div><strong>Customer record added</strong><span>Greenline Stores · 48 minutes ago</span></div></div>
            <div className="activity-item"><span className="activity-icon activity-icon--amber"><Icon name="layers" size={14} /></span><div><strong>Stock level updated</strong><span>Maize flour · 2 hours ago</span></div></div>
          </div>
        </article>
      </section>
    </div>
  );
}
