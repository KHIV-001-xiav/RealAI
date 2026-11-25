import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { salesLeads } from "@/lib/operations-data";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Sales" };

const columns = [
  { key: "reference", label: "Lead" },
  { key: "business", label: "Business" },
  { key: "contact", label: "Segment" },
  { key: "source", label: "Source" },
  { key: "value", label: "Potential value", display: "currency" },
  { key: "stage", label: "Stage", display: "status" }
] as const;

export default function SalesPage() {
  const pipeline = salesLeads.reduce((sum, lead) => sum + lead.value, 0);
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">REVENUE WORKSPACE</p><h1>Sales</h1><p className="page-lede">Follow opportunities from first enquiry to confirmed order.</p></div><span className="count-chip">Preview pipeline</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Sample sales pipeline. Leads and values are fictional; this page is not connected to a CRM or messaging channel.</span></div>
      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card"><span className="metric-label">Pipeline value</span><p className="metric-value">{formatCurrency(pipeline)}</p><p className="metric-foot">Potential value across sample leads</p></article>
        <article className="metric-card"><span className="metric-label">Open opportunities</span><p className="metric-value">{salesLeads.length}</p><p className="metric-foot">Across four pipeline stages</p></article>
        <article className="metric-card"><span className="metric-label">Follow-ups to review</span><p className="metric-value">3</p><p className="metric-foot"><span className="metric-warning">Sample reminder queue</span></p></article>
      </section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">SALES PIPELINE</p><h2>Active opportunities</h2></div><span className="panel-kicker">SAMPLE DATA</span></div><DataTable rows={[...salesLeads]} columns={columns} rowKey={(row) => row.reference} searchPlaceholder="Search lead or business..." /></section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">NEXT ACTIONS</p><h2>Follow-up priorities</h2></div></div>
        <div className="priority-list">
          <div className="priority-item"><span className="priority-number">01</span><div><strong>Kampala Wholesale</strong><p>Review the outstanding quotation and agree on the next discussion.</p></div><span className="priority-tag priority-tag--amber">Negotiation</span></div>
          <div className="priority-item"><span className="priority-number">02</span><div><strong>Greenline Stores</strong><p>Prepare a draft response to the latest product enquiry.</p></div><span className="priority-tag priority-tag--blue">Proposal</span></div>
          <div className="priority-item"><span className="priority-number">03</span><div><strong>Eastgate Supplies</strong><p>Qualify quantities, delivery location and expected order date.</p></div><span className="priority-tag">New lead</span></div>
        </div>
      </section>
    </div>
  );
}
