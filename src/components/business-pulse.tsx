type BusinessPulseWorkspace = {
  id: string;
  name: string;
  currency: string;
  lowStockProducts: number | null;
  openOrders: number | null;
  paymentFollowUp: number | null;
  inventoryNote?: string;
};

function metricValue(value: number | null) {
  return value === null ? "—" : value.toLocaleString("en-UG");
}

export function BusinessPulse({ workspaces }: { workspaces: BusinessPulseWorkspace[] }) {
  if (workspaces.length === 0) return null;

  return (
    <section className="business-pulse" aria-labelledby="business-pulse-title">
      <div className="business-pulse-heading">
        <div>
          <p className="eyebrow">BUSINESS PULSE · READ-ONLY</p>
          <h2 id="business-pulse-title">What needs attention today?</h2>
          <p className="muted">
            A quick operational check from your saved business records. No AI usage and no changes to your data.
          </p>
        </div>
        <span className="business-pulse-status">Workspace records</span>
      </div>

      <div className="business-pulse-grid">
        {workspaces.map((workspace) => (
          <article className="business-pulse-card" key={workspace.id}>
            <div className="business-pulse-card-heading">
              <div>
                <h3>{workspace.name}</h3>
                <p>{workspace.currency}</p>
              </div>
            </div>

            <div className="business-pulse-metrics">
              <div className="business-pulse-metric">
                <span>Low stock</span>
                <strong>{metricValue(workspace.lowStockProducts)}</strong>
                {workspace.lowStockProducts === null ? (
                  <small>Inventory count unavailable</small>
                ) : (
                  <small>At or below reorder level</small>
                )}
              </div>
              <div className="business-pulse-metric">
                <span>Open orders</span>
                <strong>{metricValue(workspace.openOrders)}</strong>
                <small>{workspace.openOrders === null ? "Count unavailable" : "Draft, confirmed or processing"}</small>
              </div>
              <div className="business-pulse-metric">
                <span>Payment follow-up</span>
                <strong>{metricValue(workspace.paymentFollowUp)}</strong>
                <small>{workspace.paymentFollowUp === null ? "Count unavailable" : "Unpaid, partial or under review"}</small>
              </div>
            </div>

            {workspace.inventoryNote ? (
              <p className="business-pulse-note">{workspace.inventoryNote}</p>
            ) : null}

            <div className="business-pulse-links">
              <a href="/dashboard/inventory">Review inventory <span aria-hidden="true">→</span></a>
              <a href="/dashboard/orders">Review orders <span aria-hidden="true">→</span></a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
