import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/icon";

export const metadata: Metadata = { title: "AI Workers" };

const workers: Array<{ name: string; description: string; icon: IconName; status: string; tone: string; capabilities: string[] }> = [
  { name: "Executive Agent", description: "Understands the owner's objective, retrieves authorised business information and delegates specialist work to available agents.", icon: "brain", status: "Available on demand", tone: "green", capabilities: ["Objective breakdown", "Specialist delegation", "Verified action summaries"] },
  { name: "Inventory Agent", description: "Reviews the stock ledger and confirmed order demand to identify out-of-stock items, reorder gaps and missing reorder settings. Read-only; it never reserves stock or places purchases.", icon: "layers", status: "Available · read-only", tone: "green", capabilities: ["Stock-on-hand analysis", "Confirmed-order demand", "Reorder-gap recommendations"] },
  { name: "Sales Worker", description: "Organises incoming enquiries, helps prepare quotations and highlights orders that need follow-up.", icon: "chart", status: "Planned", tone: "blue", capabilities: ["Lead follow-up", "Quotation drafts", "Sales summaries"] },
  { name: "Customer Care Worker", description: "Uses approved business information to help answer common customer questions consistently.", icon: "messages", status: "Planned", tone: "violet", capabilities: ["FAQ knowledge", "Response drafts", "Conversation summaries"] },
  { name: "Finance & Reconciliation Worker", description: "Will help compare recorded orders with payment statements and surface mismatches for review.", icon: "wallet", status: "Later phase", tone: "slate", capabilities: ["Payment matching", "Unpaid-order review", "Exception reports"] },
  { name: "Procurement & Trade Worker", description: "Longer-term orchestration for supplier discovery, quote comparison and fulfilment coordination.", icon: "globe", status: "Later phase", tone: "slate", capabilities: ["Supplier matching", "Quote comparison", "Trade workflow support"] }
];

export default function WorkersPage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">THE XIAV INTELLIGENCE LAYER</p><h1>AI workers</h1><p className="page-lede">Specialised helpers, coordinated by one operating system and governed by human permissions.</p></div><span className="count-chip">6 worker domains mapped</span></section>
      <div className="worker-principle"><div className="worker-principle-icon"><Icon name="shield-check" size={19} /></div><div><strong>People stay in control.</strong><p>The Executive Agent delegates analysis to specialised workers. The Inventory Agent is currently read-only; consequential actions remain behind server-side permissions and explicit approval.</p></div></div>
      <div className="workers-grid">
        {workers.map((worker) => <article className="worker-card" key={worker.name}>
          <div className="worker-card-top"><span className={`worker-icon worker-icon--${worker.tone}`}><Icon name={worker.icon} size={19} /></span><span className={`worker-status worker-status--${worker.tone}`}>{worker.status}</span></div>
          <h2>{worker.name}</h2><p>{worker.description}</p>
          <div className="worker-capabilities">{worker.capabilities.map((capability) => <span key={capability}>{capability}</span>)}</div>
        </article>)}
      </div>
      <p className="worker-footnote">The Executive Agent and read-only Inventory Agent are available when the owner gives an instruction. They do not run scheduled background monitoring. Other worker domains are planned; no purchasing, payments or external messages are being executed.</p>
    </div>
  );
}
