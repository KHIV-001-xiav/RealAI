import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/icon";

export const metadata: Metadata = { title: "AI Workers" };

const workers: Array<{ name: string; description: string; icon: IconName; status: string; tone: string; capabilities: string[] }> = [
  { name: "Sales Worker", description: "Organises incoming enquiries, helps prepare quotations and highlights orders that need follow-up.", icon: "chart", status: "Planned", tone: "blue", capabilities: ["Lead follow-up", "Quotation drafts", "Sales summaries"] },
  { name: "Customer Care Worker", description: "Uses approved business information to help answer common customer questions consistently.", icon: "messages", status: "Planned", tone: "violet", capabilities: ["FAQ knowledge", "Response drafts", "Conversation summaries"] },
  { name: "Inventory Worker", description: "Monitors stock records and explains which products are approaching their reorder points.", icon: "layers", status: "Planned", tone: "amber", capabilities: ["Low-stock alerts", "Movement summaries", "Reorder suggestions"] },
  { name: "Business Intelligence Worker", description: "Turns authorised workspace records into plain-language answers and useful operating signals.", icon: "brain", status: "Designing", tone: "green", capabilities: ["Read-only questions", "Trend explanations", "Decision support"] },
  { name: "Finance & Reconciliation Worker", description: "Will help compare recorded orders with payment statements and surface mismatches for review.", icon: "wallet", status: "Later phase", tone: "slate", capabilities: ["Payment matching", "Unpaid-order review", "Exception reports"] },
  { name: "Procurement & Trade Worker", description: "Longer-term orchestration for supplier discovery, quote comparison and fulfilment coordination.", icon: "globe", status: "Later phase", tone: "slate", capabilities: ["Supplier matching", "Quote comparison", "Trade workflow support"] }
];

export default function WorkersPage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">THE XIAV INTELLIGENCE LAYER</p><h1>AI workers</h1><p className="page-lede">Specialised helpers, coordinated by one operating system and governed by human permissions.</p></div><span className="count-chip">6 worker domains mapped</span></section>
      <div className="worker-principle"><div className="worker-principle-icon"><Icon name="shield-check" size={19} /></div><div><strong>People stay in control.</strong><p>Workers will begin with read-only insight. Any consequential action must pass server-side permission checks and explicit human approval.</p></div></div>
      <div className="workers-grid">
        {workers.map((worker) => <article className="worker-card" key={worker.name}>
          <div className="worker-card-top"><span className={`worker-icon worker-icon--${worker.tone}`}><Icon name={worker.icon} size={19} /></span><span className={`worker-status worker-status--${worker.tone}`}>{worker.status}</span></div>
          <h2>{worker.name}</h2><p>{worker.description}</p>
          <div className="worker-capabilities">{worker.capabilities.map((capability) => <span key={capability}>{capability}</span>)}</div>
        </article>)}
      </div>
      <p className="worker-footnote">These are product definitions, not active autonomous agents. No external messages, payments or business changes are being executed.</p>
    </div>
  );
}
