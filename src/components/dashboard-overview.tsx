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
  needsYou = [],
  xiavDid = [],
}: {
  metrics: DashboardMetrics;
  stockComplete: boolean;
  loadFailed: boolean;
  alerts: Alert[];
  activity: Activity[];
  pendingApprovals: number;
  hasWorkspace: boolean;
  needsYou?: Alert[];
  xiavDid?: Activity[];
}) {
  if (!hasWorkspace) {
    return (
      <section className="dashboard-metrics-empty">
        <h2>Your shop numbers will appear here</h2>
        <p>Save your business name, then add a product. XiAV only shows figures from your real records.</p>
      </section>
    );
  }

  if (loadFailed) {
    return (
      <section className="dashboard-metrics-empty" role="alert">
        <h2>XiAV could not load today’s numbers</h2>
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
          <span>Money in from orders</span>
          <strong>{formatCurrencyTotals(metrics.recordedSales)}</strong>
          <small>Orders that were not cancelled</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Already paid</span>
          <strong>{formatCurrencyTotals(metrics.paidSales)}</strong>
          <small>Orders marked as paid</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Orders</span>
          <strong>{metrics.orderCount}</strong>
          <small>{metrics.openOrderCount} still open · {metrics.unpaidOrderCount} not yet paid</small>
        </article>
        <article className="dashboard-metric-card">
          <span>Customers</span>
          <strong>{metrics.customerCount}</strong>
          <small>People who buy from you</small>
        </article>
        <article className="dashboard-metric-card">
          <span>My stock</span>
          <strong>{metrics.productCount}</strong>
          <small>
            {stockComplete
              ? metrics.lowStockCount + " running low"
              : "Stock totals could not be counted fully"}
          </small>
        </article>
        <article className="dashboard-metric-card">
          <span>Waiting for your OK</span>
          <strong>{pendingApprovals}</strong>
          <small>Changes XiAV will not make alone</small>
        </article>
      </div>

      <div className="dashboard-trend-card">
        <div>
          <p className="eyebrow">LAST 7 DAYS</p>
          <h2>Order money this week</h2>
          <p className="muted">Each bar uses real order totals. Empty days stay empty.</p>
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
          <p className="eyebrow">YOUR OK</p>
          <h2>Needs you</h2>
          {needsYou.length === 0 ? (
            <p className="muted">Nothing is waiting for you right now.</p>
          ) : (
            <ul className="dashboard-alert-list">
              {needsYou.map((alert) => (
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
          <p className="eyebrow">AUTOMATION</p>
          <h2>XiAV did this for you</h2>
          {xiavDid.length === 0 ? (
            <p className="muted">When XiAV prepares a receipt, rider or supply order, it will show here.</p>
          ) : (
            <ul className="dashboard-activity-list">
              {xiavDid.map((item) => (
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

      <div className="dashboard-split-grid">
        <article className="dashboard-panel-card">
          <p className="eyebrow">CHECK THESE</p>
          <h2>Needs attention</h2>
          {alerts.length === 0 ? (
            <p className="muted">Nothing urgent from your current records. You can still record today’s sales.</p>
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
            <p className="muted">No recent orders or customers yet. Tap Money to record a sale.</p>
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
