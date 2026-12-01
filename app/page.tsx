import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icon";
import { DataTable } from "@/components/data-table";
import { formatCurrency } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

const orderColumns = [
  { key: "order_number", label: "Order" },
  { key: "status", label: "Status", display: "status" },
  { key: "total_amount", label: "Amount", display: "currency" },
  { key: "date", label: "Created" }
] as const;

export default async function DashboardPage() {
  const { supabase, userId, workspace } = await getWorkspaceContext();
  if (!userId) redirect("/welcome");
  if (!workspace) redirect("/onboarding");

  const monthParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit"
  }).formatToParts(new Date());
  const monthKey = `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}`;
  const monthStart = new Date(`${monthKey}-01T00:00:00+03:00`);

  const [{ data: customers, error: customersError }, { data: products, error: productsError }, { data: orders, error: ordersError }, { data: movements, error: movementsError }] = await Promise.all([
    supabase.from("customers")
      .select("id, is_active")
      .eq("organization_id", workspace.id)
      .limit(5000),
    supabase.from("products")
      .select("id, name, reorder_level, is_active")
      .eq("organization_id", workspace.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(1000),
    supabase.from("orders")
      .select("id, order_number, status, total_amount, currency, created_at")
      .eq("organization_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("stock_movements")
      .select("product_id, quantity_delta")
      .eq("organization_id", workspace.id)
      .limit(10000)
  ]);

  const stockByProduct = new Map<string, number>();
  for (const movement of movements ?? []) {
    stockByProduct.set(
      movement.product_id,
      (stockByProduct.get(movement.product_id) ?? 0) + Number(movement.quantity_delta)
    );
  }

  const lowStockProducts = (products ?? [])
    .map((product) => ({
      ...product,
      stock: stockByProduct.get(product.id) ?? 0,
      reorderAt: Number(product.reorder_level)
    }))
    .filter((product) => product.reorderAt > 0 && product.stock <= product.reorderAt)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 5);

  const activeCustomers = (customers ?? []).filter((customer) => customer.is_active).length;
  const openOrders = (orders ?? []).filter((order) => ["draft", "confirmed", "processing"].includes(order.status)).length;
  const monthSales = (orders ?? [])
    .filter((order) => new Date(order.created_at) >= monthStart && ["confirmed", "processing", "fulfilled"].includes(order.status))
    .reduce((total, order) => total + Number(order.total_amount), 0);

  const recentOrders = (orders ?? []).slice(0, 5).map((order) => ({
    ...order,
    total_amount: Number(order.total_amount),
    date: new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" }).format(new Date(order.created_at)),
    statusTone: order.status === "fulfilled" ? "success" : order.status === "cancelled" ? "warning" : "info"
  }));

  const hasQueryError = customersError || productsError || ordersError || movementsError;
  const monthLabel = new Intl.DateTimeFormat("en-UG", { month: "long", year: "numeric", timeZone: "Africa/Kampala" }).format(new Date());

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <p className="eyebrow">LIVE WORKSPACE · {workspace.name.toUpperCase()}</p>
          <h1>Your business, <span>in view.</span></h1>
          <p className="page-lede">Your real records, in one place. This overview updates from your business workspace.</p>
        </div>
        <Link className="button button--primary" href="/customers"><Icon name="user-plus" size={15} />Add customer</Link>
      </section>

      {hasQueryError && <p className="auth-message auth-message--error" role="alert">Some business metrics could not be loaded. Check your connection and refresh the page.</p>}

      <section className="metrics-grid" aria-label="Live business summary">
        <article className="metric-card">
          <div className="metric-topline"><span className="metric-label">Sales · {monthLabel}</span><span className="metric-icon metric-icon--blue"><Icon name="chart" size={17} /></span></div>
          <p className="metric-value">{formatCurrency(monthSales, workspace.default_currency)}</p>
          <p className="metric-foot"><span>Confirmed, processing and fulfilled orders</span></p>
        </article>
        <article className="metric-card">
          <div className="metric-topline"><span className="metric-label">Open orders</span><span className="metric-icon metric-icon--violet"><Icon name="package" size={17} /></span></div>
          <p className="metric-value">{openOrders.toLocaleString("en-UG")}</p>
          <p className="metric-foot"><span>Draft, confirmed or processing</span></p>
        </article>
        <article className="metric-card">
          <div className="metric-topline"><span className="metric-label">Low-stock products</span><span className="metric-icon metric-icon--amber"><Icon name="layers" size={17} /></span></div>
          <p className="metric-value">{lowStockProducts.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot"><span className="metric-warning">At or below reorder level</span></p>
        </article>
        <article className="metric-card">
          <div className="metric-topline"><span className="metric-label">Active customers</span><span className="metric-icon metric-icon--green"><Icon name="users" size={17} /></span></div>
          <p className="metric-value">{activeCustomers.toLocaleString("en-UG")}</p>
          <p className="metric-foot"><span>{(customers ?? []).length.toLocaleString("en-UG")} total customer records</span></p>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-heading"><div><p className="eyebrow">CORE OPERATIONS</p><h2>Recent orders</h2></div><Link className="text-link" href="/orders">Open orders <Icon name="arrow-up-right" size={14} /></Link></div>
          {recentOrders.length > 0
            ? <DataTable rows={recentOrders} columns={orderColumns} rowKey="id" currency={workspace.default_currency} compact />
            : <div className="operations-empty"><strong>No orders recorded yet</strong><span>When you start recording sales, your most recent orders will appear here.</span></div>}
        </article>
        <aside className="panel insight-panel">
          <div className="insight-orb"><Icon name="diamond" size={21} /></div><p className="eyebrow">XIAV INTELLIGENCE</p><h2>See the signal.<br /><span>Act with confidence.</span></h2>
          <p className="insight-copy">The live workspace is connected. XiAV&apos;s AI workers will be built to use approved business records and explain recommended actions.</p><div className="insight-divider" />
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>Business records stay scoped to your workspace.</span></div>
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>Important actions require authorised approval.</span></div>
          <div className="insight-row"><span className="insight-check"><Icon name="check" size={13} /></span><span>Changes can be traced through the data layer.</span></div>
          <Link className="insight-link" href="/workers">Explore AI workers <Icon name="arrow-right" size={14} /></Link>
        </aside>
      </section>

      <section className="bottom-grid">
        <article className="panel">
          <div className="panel-heading"><div><p className="eyebrow">INVENTORY CONTROL</p><h2>Items to review</h2></div><Link className="text-link" href="/inventory">View inventory <Icon name="arrow-up-right" size={14} /></Link></div>
          {lowStockProducts.length > 0
            ? <div className="stock-list">{lowStockProducts.map((item) => <div className="stock-row" key={item.id}><div className="product-avatar">{item.name.slice(0, 2).toUpperCase()}</div><div className="stock-product"><strong>{item.name}</strong><span>Reorder at {item.reorderAt}</span></div><div className="stock-count"><strong>{item.stock}</strong><span>on hand</span></div><span className="status-badge status-badge--warning">Review</span></div>)}</div>
            : <div className="operations-empty"><strong>No reorder alerts</strong><span>Add products and record opening stock to activate inventory monitoring.</span></div>}
        </article>
        <article className="panel">
          <div className="panel-heading"><div><p className="eyebrow">WORKSPACE STATUS</p><h2>{workspace.name}</h2></div><span className="panel-kicker">CONNECTED</span></div>
          <div className="workspace-facts">
            <div><span>Country</span><strong>{workspace.country_code}</strong></div>
            <div><span>Default currency</span><strong>{workspace.default_currency}</strong></div>
            <div><span>Product records</span><strong>{(products ?? []).length.toLocaleString("en-UG")}</strong></div>
            <div><span>Customer records</span><strong>{(customers ?? []).length.toLocaleString("en-UG")}</strong></div>
          </div>
        </article>
      </section>
    </div>
  );
}
