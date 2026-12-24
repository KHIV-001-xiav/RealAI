import Link from "next/link";
import { formatCurrencyTotals, type DashboardMetrics } from "@/lib/dashboard/metrics";

type Alert = { title: string; detail: string; href: string };
type Activity = { title: string; detail: string; when: string };

export function DashboardOverview({
  metrics,
  stockComplete,
  loadFailed,
  alerts,
  activity,
  pendingApprovals,
  hasWorkspace,
}: {
  metrics: DashboardMetrics;
  stockComplete: boolean;
  loadFailed: boolean;
  alerts: Alert[];
  activity: Activity[];
  pendingApprovals: number;
  hasWorkspace: boolean;
}) {
  if (!hasWorkspace) {
    return (
      <section className="dashboard-metrics-empty">
        <h2>Your business numbers will appear here</h2>
        <p>Create a workspace, then add products, customers and orders. XiAV only shows figures from your real records.</p>
      </section>
    );
  }

  if (loadFailed) {
    return (
      <section className="dashboard-metrics-empty" role="alert">
        <h2>Business figures could not be loaded</h2>
        <p>Refresh the page. XiAV will not guess sales, stock or customer totals.</p>
      </section>
    );
  }

  const maxDay = Math.max(
    1,
    ...metrics.salesByDay.map((day) => day.totals.reduce((sum, item) => sum + item.amount, 0)),
  );

  return (
    <section className="dashboard-metrics" aria-label="Business figures from live records">
      <div className="dashboard-metric-grid">
        <article className="dashboard-metric-card">
          <span>Recorded sales</span>
          <strong>{formatCurrencyTotals(metrics.recordedSales)}</strong>
          <small>Orders that were not cancelled</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Paid sales</span>
          <strong>{formatCurrencyTotals(metrics.paidSales)}</strong>
          <small>Orders marked paid in XiAV</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Orders</span>
          <strong>{metrics.orderCount}</strong>
          <small>{metrics.openOrderCount} still open · {metrics.unpaidOrderCount} unpaid</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Customers</span>
          <strong>{metrics.customerCount}</strong>
          <small>Active customer records</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Inventory</span>
          <strong>{metrics.productCount}</strong>
          <small>
            {stockComplete
              ? metrics.lowStockCount + " at or below reorder level"
              : "Stock totals could not be calculated completely"}
          </small>
        </article>
        <article className="dashboard-metric-card">
          <span>Waiting for approval</span>
          <strong>{pendingApprovals}</strong>
          <small>Actions XiAV will not take alone</small>
        </article>
      </div>

      <div className="dashboard-trend-card">
        <div>
          <p className="eyebrow">LAST 7 DAYS</p>
          <h2>Recorded order value</h2>
          <p className="muted">Each bar uses actual order totals from your workspaces. Empty days stay empty.</p>
        </div>
        <div className="dashboard-trend-bars" role="img" aria-label="Seven day recorded order value">
          {metrics.salesByDay.map((day) => {
            const amount = day.totals.reduce((sum, item) => sum + item.amount, 0);
            const height = Math.max(6, Math.round((amount / maxDay) * 88));
            return (
              <div className="dashboard-trend-bar" key={day.date}>
                <span style={{ height }} />
                <small>{day.date.slice(5)}</small>
              </div>
            );
          })}
        </div>
      </div>

      <div className="dashboard-split-grid">
        <article className="dashboard-panel-card">
          <p className="eyebrow">ALERTS</p>
          <h2>Needs attention</h2>
          {alerts.length === 0 ? (
            <p className="muted">No low-stock, unpaid or approval alerts from the current records.</p>
          ) : (
            <ul className="dashboard-alert-list">
              {alerts.map((alert) => (
                <li key={alert.title + alert.detail}>
                  <Link href={alert.href}>
                    <strong>{alert.title}</strong>
                    <span>{alert.detail}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
        <article className="dashboard-panel-card">
          <p className="eyebrow">ACTIVITY</p>
          <h2>Recent records</h2>
          {activity.length === 0 ? (
            <p className="muted">No recent orders, products or customers yet.</p>
          ) : (
            <ul className="dashboard-activity-list">
              {activity.map((item) => (
                <li key={item.title + item.when}>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                  <small>{item.when}</small>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}
