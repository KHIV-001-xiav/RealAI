import type { Metadata } from "next";
import { Icon } from "@/components/icon";
import { revenueSeries } from "@/lib/operations-data";

export const metadata: Metadata = { title: "Business Intelligence" };

const signals = [
  { title: "Stock pressure", detail: "Three sample products are below their reorder point.", tag: "Inventory", tone: "amber", icon: "layers" as const },
  { title: "Sales concentration", detail: "A small group of repeat buyers represents a large share of the sample pipeline.", tag: "Sales", tone: "blue", icon: "chart" as const },
  { title: "Payment matching", detail: "Two sample transactions need a human reconciliation review.", tag: "Finance", tone: "green", icon: "wallet" as const }
];

export default function IntelligencePage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">THE DECISION LAYER</p><h1>Intelligence</h1><p className="page-lede">Turn business activity into signals that help people decide what to do next.</p></div><span className="count-chip">Analytics preview</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Charts and insights use demonstration values. Predictive models and live workspace data have not been connected.</span></div>
      <section className="panel analytics-panel">
        <div className="panel-heading"><div><p className="eyebrow">REVENUE TREND</p><h2>Six-month sales pulse</h2></div><span className="panel-kicker">INDEXED SAMPLE VALUES</span></div>
        <div className="chart-area">
          {revenueSeries.map((item) => <div className="chart-column" key={item.label}><div className="chart-track"><div className="chart-bar" style={{ height: `${item.amount}%` }} title={`${item.label}: ${item.amount}`} /></div><span>{item.label}</span></div>)}
        </div>
        <div className="chart-caption"><span><i /> Relative revenue index</span><span>Illustrative data · not actual sales</span></div>
      </section>
      <section className="signals-grid">
        {signals.map((signal) => <article className="signal-card" key={signal.title}>
          <div className={`signal-icon signal-icon--${signal.tone}`}><Icon name={signal.icon} size={19} /></div>
          <span className={`signal-tag signal-tag--${signal.tone}`}>{signal.tag}</span>
          <h2>{signal.title}</h2><p>{signal.detail}</p>
        </article>)}
      </section>
      <section className="worker-principle"><div className="worker-principle-icon"><Icon name="shield-check" size={19} /></div><div><strong>Explainable, permission-aware intelligence.</strong><p>XiAV should show which records support each insight, respect workspace access rules and keep people responsible for business decisions.</p></div></section>
    </div>
  );
}
