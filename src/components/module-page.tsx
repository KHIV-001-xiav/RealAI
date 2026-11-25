import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import type { ProductModule } from "@/lib/product-modules";

const statusLabels = {
  foundation: "Foundation",
  planned: "Planned",
  research: "Research stage"
} as const;

export function ModulePage({ module }: { module: ProductModule }) {
  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">REALAI MODULE / {module.group.toUpperCase()}</p>
          <div className="module-title-row">
            <span className="module-title-icon">{module.icon}</span>
            <h1>{module.label}</h1>
          </div>
          <p className="page-subtitle">{module.description}</p>
        </div>
        <span className={"status-badge status-" + module.status}>{statusLabels[module.status]}</span>
      </div>

      <section className="module-intro-card">
        <div className="module-intro-orb">{module.icon}</div>
        <div>
          <p className="eyebrow">THE REALAI OPERATING SYSTEM</p>
          <h2>This module is part of the platform plan.</h2>
          <p>RealAI is being built in stages. This page makes the intended role of this module visible while the underlying business records, permissions, and workflows are implemented and tested.</p>
        </div>
      </section>

      <div className="section-heading"><div><p className="eyebrow">CAPABILITIES</p><h2>What this module will support</h2></div></div>
      <div className="capability-grid">
        {module.capabilities.map((capability, index) => (
          <article className="capability-card" key={capability}>
            <span className="capability-number">0{index + 1}</span>
            <h3>{capability}</h3>
          </article>
        ))}
      </div>

      <section className="next-step-card">
        <div><p className="eyebrow">NEXT IMPLEMENTATION STEP</p><h2>Build it on a trusted foundation.</h2><p>{module.nextStep}</p></div>
        <Link className="button button-secondary" href="/">Back to overview <span aria-hidden="true">→</span></Link>
      </section>
      <p className="sample-notice">This is a product-planning view, not a live or connected business module. No real business data is being processed.</p>
    </AppShell>
  );
}