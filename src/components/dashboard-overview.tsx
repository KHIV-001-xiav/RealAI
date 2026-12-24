import Link from "next/link";
import { formatCurrencyTotals, type DashboardMetrics } from "@/lib/dashboard/metrics";
import { getRequestMessages } from "@/lib/i18n/server";

type Alert = { title: string; detail: string; href: string };
type Activity = { title: string; detail: string; when: string };

export async function DashboardOverview({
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
  const { messages } = await getRequestMessages();
  if (!hasWorkspace) {
    return (
      <section className="dashboard-metrics-empty">
        <h2>{messages.today.numbersAppear}</h2>
        <p>{messages.today.numbersHelp}</p>
      </section>
    );
  }

  if (loadFailed) {
    return (
      <section className="dashboard-metrics-empty" role="alert">
        <h2>{messages.today.numbersFailed}</h2>
        <p>{messages.today.numbersFailedHelp}</p>
      </section>
    );
  }

  const maxDay = Math.max(
    1,
    ...metrics.salesByDay.map((day) => day.totals.reduce((sum, item) => sum + item.amount, 0)),
  );

  return (
    <section className="dashboard-metrics" aria-label={messages.today.figures}>
      <div className="dashboard-metric-grid">
        <article className="dashboard-metric-card">
          <span>{messages.today.moneyFromOrders}</span>
          <strong>{formatCurrencyTotals(metrics.recordedSales)}</strong>
          <small>{messages.today.notCancelled}</small>
        </article>
        <article className="dashboard-metric-card">
          <span>{messages.today.alreadyPaid}</span>
          <strong>{formatCurrencyTotals(metrics.paidSales)}</strong>
          <small>{messages.today.markedPaid}</small>
        </article>
        <article className="dashboard-metric-card">
          <span>{messages.nav.orders}</span>
          <strong>{metrics.orderCount}</strong>
          <small>{messages.today.stillOpen.replace("{open}", String(metrics.openOrderCount)).replace("{unpaid}", String(metrics.unpaidOrderCount))}</small>
        </article>
        <article className="dashboard-metric-card">
          <span>{messages.nav.customers}</span>
          <strong>{metrics.customerCount}</strong>
          <small>{messages.today.peopleBuy}</small>
        </article>
        <article className="dashboard-metric-card">
          <span>{messages.nav.stock}</span>
          <strong>{metrics.productCount}</strong>
          <small>
            {stockComplete
              ? messages.today.runningLow.replace("{count}", String(metrics.lowStockCount))
              : messages.today.stockIncomplete}
          </small>
        </article>
        <article className="dashboard-metric-card">
          <span>{messages.nav.approvals}</span>
          <strong>{pendingApprovals}</strong>
          <small>{messages.today.changesWait}</small>
        </article>
      </div>

      <div className="dashboard-trend-card">
        <div>
          <p className="eyebrow">{messages.today.last7}</p>
          <h2>{messages.today.weekMoney}</h2>
          <p className="muted">{messages.today.weekHelp}</p>
        </div>
        <div className="dashboard-trend-bars" role="img" aria-label={messages.today.weekChart}>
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
          <p className="eyebrow">{messages.today.yourOk}</p>
          <h2>{messages.home.needsYou}</h2>
          {needsYou.length === 0 ? (
            <p className="muted">{messages.today.nothingWaiting}</p>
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
          <p className="eyebrow">{messages.today.automation}</p>
          <h2>{messages.today.xiavDid}</h2>
          {xiavDid.length === 0 ? (
            <p className="muted">{messages.today.xiavDidEmpty}</p>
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
          <p className="eyebrow">{messages.today.checkThese}</p>
          <h2>{messages.today.needsAttention}</h2>
          {alerts.length === 0 ? (
            <p className="muted">{messages.today.nothingUrgent}</p>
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
          <p className="eyebrow">{messages.today.activity}</p>
          <h2>{messages.today.recent}</h2>
          {activity.length === 0 ? (
            <p className="muted">{messages.today.noRecent}</p>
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
