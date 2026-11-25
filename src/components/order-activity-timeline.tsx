import { formatMinorCurrency } from "@/lib/currency";

type ActivityEvent = {
  id: string;
  event_type: string;
  event_data: Record<string, unknown> | null;
  actor_id: string | null;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  draft: "Draft",
  pending: "Pending review",
  confirmed: "Confirmed",
  processing: "Processing",
  ready: "Ready for dispatch",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled"
};

function eventTitle(eventType: string) {
  if (eventType === "order.created") return "Order created";
  if (eventType === "order.status_changed") return "Fulfilment status changed";
  return eventType.replace(/[._]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function eventDescription(event: ActivityEvent) {
  const data = event.event_data ?? {};
  if (event.event_type === "order.created") {
    const lineCount = typeof data.line_count === "number" ? data.line_count : null;
    const currency = typeof data.currency === "string" ? data.currency : null;
    const totalMinor = typeof data.total_minor === "number" || typeof data.total_minor === "string"
      ? data.total_minor
      : null;
    const total = totalMinor !== null && currency
      ? ` · ${formatMinorCurrency(totalMinor, currency)}`
      : "";
    return `A draft order was recorded${lineCount === null ? "" : ` with ${lineCount} line item${lineCount === 1 ? "" : "s"}`}${total}.`;
  }

  if (event.event_type === "order.status_changed") {
    const from = typeof data.from === "string" ? statusLabels[data.from] ?? data.from : "Previous status";
    const to = typeof data.to === "string" ? statusLabels[data.to] ?? data.to : "New status";
    return `${from} → ${to}.`;
  }

  return "An order-related event was recorded.";
}

export function OrderActivityTimeline({
  events,
  loadError
}: {
  events: ActivityEvent[];
  loadError: boolean;
}) {
  return (
    <section className="panel order-detail-panel order-activity-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">ADMIN ACTIVITY LOG</p><h2>Order history</h2></div>
        <span className="customer-count">Latest 30 events</span>
      </div>

      {loadError ? (
        <div className="auth-setup" role="alert">
          The activity log could not be loaded. Check the audit_events table grants and owner/admin row-level security policy in the development schema.
        </div>
      ) : events.length === 0 ? (
        <p className="order-activity-empty">No audit events are available for this order yet. New order creation and status changes are recorded here.</p>
      ) : (
        <ol className="order-activity-list">
          {events.map((event) => (
            <li className="order-activity-item" key={event.id}>
              <span className="order-activity-rail"><span className="order-activity-dot" /></span>
              <div className="order-activity-copy">
                <strong>{eventTitle(event.event_type)}</strong>
                <p>{eventDescription(event)}</p>
                <small>
                  {event.actor_id ? "Workspace member" : "System"} · {new Date(event.created_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}
                </small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
