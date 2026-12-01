import type { Metadata } from "next";
import { Icon } from "@/components/icon";
import { tradeRequests } from "@/lib/operations-data";

export const metadata: Metadata = { title: "Trade Network" };

const steps = ["Buyer request", "Supplier discovery", "Quote comparison", "Logistics planning", "Verified settlement"];

export default function TradePage() {
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">REGIONAL COMMERCE ORCHESTRATION</p><h1>Trade network</h1><p className="page-lede">A future coordination layer connecting buyers, suppliers and fulfilment partners.</p></div><span className="count-chip">Concept preview</span></section>
      <div className="demo-notice"><span className="demo-dot" /><span>Trade requests below are fictional examples. XiAV does not currently match counterparties, negotiate contracts, book transport or move money.</span></div>
      <section className="trade-hero">
        <div><p className="eyebrow">FROM FRAGMENTED TRADE TO COORDINATED FLOWS</p><h2>Make the supply chain<br /><span>visible and actionable.</span></h2><p>Over time, XiAV can help structure demand, compare supply, coordinate logistics and track verified fulfilment across trade corridors.</p></div>
        <div className="trade-orbit"><div className="orbit-ring orbit-ring--one" /><div className="orbit-ring orbit-ring--two" /><span className="orbit-core"><Icon name="globe" size={30} /></span><span className="orbit-node orbit-node--top">BUY</span><span className="orbit-node orbit-node--right">MOVE</span><span className="orbit-node orbit-node--bottom">SELL</span><span className="orbit-node orbit-node--left">VERIFY</span></div>
      </section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">ILLUSTRATIVE DEMAND</p><h2>Trade requests</h2></div><span className="panel-kicker">SAMPLE DATA</span></div>
        <div className="trade-request-list">{tradeRequests.map((request) => <article className="trade-request" key={request.reference}>
          <div className="trade-request-mark"><Icon name="package" size={18} /></div>
          <div className="trade-request-main"><span className="trade-reference">{request.reference} · {request.buyer}</span><h3>{request.commodity}</h3><p>{request.quantity} <span>•</span> {request.corridor}</p></div>
          <span className={`priority-tag priority-tag--${request.tone}`}>{request.stage}</span>
        </article>)}</div>
      </section>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">FUTURE TRANSACTION FLOW</p><h2>From demand to fulfilment</h2></div></div>
        <div className="trade-steps">{steps.map((step, index) => <div className="trade-step" key={step}><span>{String(index + 1).padStart(2, "0")}</span><strong>{step}</strong>{index < steps.length - 1 && <Icon name="arrow-right" size={15} />}</div>)}</div>
      </section>
    </div>
  );
}
