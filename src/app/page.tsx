import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { AppShell } from "@/components/app-shell";
import { demoActivity, demoMetrics, demoOrders, demoSales, demoStock, demoWorkers } from "@/lib/demo-data";
import { productModules } from "@/lib/product-modules";

export default function DashboardPage() {
  if (isSupabaseConfigured()) redirect("/workspace");
  return (
    <AppShell>
      <div className="page-heading dashboard-heading">
        <div>
          <p className="eyebrow">BUSINESS COMMAND CENTRE · WORKSPACE OVERVIEW</p>
          <h1>Your business, in one clear view.</h1>
          <p className="page-subtitle">See what is happening, what needs attention, and where to act next.</p>
        </div>
        <div className="heading-actions">
          <span className="sample-data-tag"><span /> Sample data</span>
          <Link className="button button-primary" href="/orders">Explore orders <span aria-hidden="true">→</span></Link>
        </div>
      </div>
      <section className="welcome-banner">
        <div className="welcome-copy">
          <p className="eyebrow eyebrow-light">THE XIAV COMMAND CENTRE</p>
          <h2>Run the business.<br /><span>See the bigger picture.</span></h2>
          <p>Bring customers, orders, stock, and intelligent assistance into one connected workspace.</p>
          <Link href="/workers" className="banner-link">Explore the AI workforce <span aria-hidden="true">→</span></Link>
        </div>
        <div className="banner-visual" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
          <div className="orbit-core"><span>X</span><small>XIAV</small></div>
          <span className="orbit-node node-sales">S</span><span className="orbit-node node-stock">I</span><span className="orbit-node node-finance">F</span><span className="orbit-node node-trade">T</span>
        </div>
        <div className="banner-glow" />
      </section>
      <div className="section-heading metrics-heading">
        <div><p className="eyebrow">BUSINESS PULSE</p><h2>Today&apos;s overview</h2></div>
        <span className="muted-caption">Illustrative figures · Not connected to a real business</span>
      </div>
      <section className="metric-grid" aria-label="Sample business metrics">
        {demoMetrics.map((metric) => (
          <article className="metric-card" key={metric.label}>
            <div className="metric-top"><span>{metric.label}</span><span className="metric-more">•••</span></div>
            <strong className="metric-value">{metric.value}</strong>
            <div className="metric-bottom"><span className={"metric-change " + metric.tone}>{metric.change}</span><span>{metric.note}</span></div>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <section className="panel sales-panel">
          <div className="panel-heading"><div><p className="eyebrow">PERFORMANCE</p><h2>Sales activity</h2></div><span className="panel-period">Last 7 days <span>⌄</span></span></div>
          <div className="sales-summary"><strong>UGX 11.9M</strong><span className="sales-trend">↗ 12.8% <small>vs previous week</small></span></div>
          <div className="chart-area">
            <div className="chart-y-labels"><span>3.0M</span><span>2.0M</span><span>1.0M</span><span>0</span></div>
            <div className="chart-bars">
              {demoSales.map((item) => (
                <div className="chart-column" key={item.day}>
                  <div className="chart-bar-track"><div className="chart-bar" style={{ height: item.height + "%" }} title={"UGX " + item.amount} /></div>
                  <span>{item.day}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="panel stock-panel">
          <div className="panel-heading"><div><p className="eyebrow">NEEDS ATTENTION</p><h2>Stock watch</h2></div><Link href="/inventory" className="text-link">View inventory →</Link></div>
          <div className="stock-list">
            {demoStock.map((item) => (
              <div className="stock-item" key={item.name}>
                <div className="stock-item-top"><div><strong>{item.name}</strong><small>{item.detail}</small></div><span className="stock-quantity">{item.quantity}</span></div>
                <div className="stock-progress"><span style={{ width: item.level + "%" }} /></div>
                <div className="stock-item-bottom"><span>Reorder level: {item.threshold}</span><span className="stock-warning">Low stock</span></div>
              </div>
            ))}
          </div>
        </section>
        <section className="panel orders-panel">
          <div className="panel-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent orders</h2></div><Link href="/orders" className="text-link">All orders →</Link></div>
          <div className="table-wrap">
            <table className="orders-table">
              <thead><tr><th>ORDER</th><th>CUSTOMER</th><th>AMOUNT</th><th>STATUS</th></tr></thead>
              <tbody>
                {demoOrders.map((order) => (
                  <tr key={order.id}><td><strong>{order.id}</strong><small>{order.items}</small></td><td>{order.customer}</td><td className="amount-cell">{order.amount}</td><td><span className={"order-status " + order.tone}>{order.status}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading"><div><p className="eyebrow">WORKSPACE LOG</p><h2>Recent activity</h2></div><span className="activity-live"><span /> Preview</span></div>
          <div className="activity-list">
            {demoActivity.map((activity) => (
              <div className="activity-item" key={activity.title}>
                <span className="activity-icon">{activity.icon}</span>
                <div><strong>{activity.title}</strong><p>{activity.detail}</p><small>{activity.time}</small></div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="workers-section">
        <div className="section-heading"><div><p className="eyebrow">ONE INTELLIGENT WORKFORCE</p><h2>AI workers, working together.</h2><p className="section-description">Specialised assistance built around your business context, with people in control.</p></div><Link href="/workers" className="text-link">View workforce plan →</Link></div>
        <div className="worker-grid">
          {demoWorkers.map((worker) => (
            <article className="worker-card" key={worker.name}>
              <span className="worker-icon">{worker.icon}</span><span className="worker-state">{worker.state}</span>
              <h3>{worker.name}</h3><p>{worker.detail}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="modules-section">
        <div className="section-heading"><div><p className="eyebrow">THE CONNECTED PLATFORM</p><h2>One system. Connected business functions.</h2></div></div>
        <div className="module-shortcuts">
          {productModules.filter((item) => item.slug !== "settings").slice(0, 8).map((item) => (
            <Link className="module-shortcut" href={"/" + item.slug} key={item.slug}>
              <span className="module-shortcut-icon">{item.icon}</span><span><strong>{item.label}</strong><small>{item.status === "research" ? "Research stage" : item.status === "foundation" ? "Foundation" : "Planned module"}</small></span><span className="shortcut-arrow">↗</span>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}