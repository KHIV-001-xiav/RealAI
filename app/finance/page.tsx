import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { transactions } from "@/lib/operations-data";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Finance" };

const columns = [
  { key: "reference", label: "Reference" },
  { key: "description", label: "Description" },
  { key: "date", label: "Date" },
  { key: "category", label: "Flow" },
  { key: "amount", label: "Amount", display: "currency" },
  { key: "status", label: "Review", display: "status" }
] as const;

export default function FinancePage() {
  const incoming = transactions.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
  const outgoing = Math.abs(transactions.filter((item) => item.amount < 0).reduce((sum, item) => sum + item.amount, 0));
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">FINANCIAL VISIBILITY</p><h1>Finance</h1><p className="page-lede">Bring payment records, operating costs and reconciliation exceptions into view.</p></div><span className="count-chip">Finance preview</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Illustrative figures only. No bank, mobile-money provider, payment gateway or accounting system is connected.</span></div>
      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card"><span className="metric-label">Recorded inflows</span><p className="metric-value">{formatCurrency(incoming)}</p><p className="metric-foot">Sample transactions shown below</p></article>
        <article className="metric-card"><span className="metric-label">Recorded outflows</span><p className="metric-value">{formatCurrency(outgoing)}</p><p className="metric-foot">Sample operating payments</p></article>
        <article className="metric-card"><span className="metric-label">Items needing review</span><p className="metric-value">2</p><p className="metric-foot"><span className="metric-warning">Not yet reconciled</span></p></article>
      </section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">TRANSACTION REGISTER</p><h2>Recent money movements</h2></div><span className="panel-kicker">SAMPLE DATA</span></div><DataTable rows={[...transactions]} columns={columns} rowKey={(row) => row.reference} searchPlaceholder="Search transaction or reference..." /></section>
      <section className="worker-principle"><div className="worker-principle-icon"> <span className="finance-symbol">!</span> </div><div><strong>Reconciliation before automation.</strong><p>XiAV will first identify mismatches between recorded orders and payment statements. Payment execution and lending decisions are outside this preview.</p></div></section>
    </div>
  );
}
