import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { OrderStatusForm } from "@/components/order-status-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";
import { formatMinorCurrency } from "@/lib/currency";
import { OrderActivityTimeline } from "@/components/order-activity-timeline";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Order details | XiAV",
  description: "Review order line items, customer information, and fulfilment status."
};

type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string;
  status: string;
  currency: string;
  total_minor: number | string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
type CustomerRow = { id: string; name: string; phone: string | null; email: string | null };
type OrderItemRow = {
  id: string;
  product_id: string;
  description: string;
  quantity: number | string;
  unit_price_minor: number | string;
  line_total_minor: number | string;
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

const workflow = ["draft", "pending", "confirmed", "processing", "ready", "dispatched", "delivered"];
const nextTransitions: Record<string, string[]> = {
  draft: ["pending"],
  pending: ["confirmed"],
  confirmed: ["processing"],
  processing: ["ready"],
  ready: ["dispatched"],
  dispatched: ["delivered"],
  delivered: [],
  cancelled: []
};

const managerRoles = ["owner", "admin", "manager"];
const operatorRoles = [...managerRoles, "staff"];

export default async function OrderDetailPage({
  params
}: {
  params: Promise<{ orderId: string }>;
}) {
  if (!isSupabaseConfigured()) redirect("/");
  const { orderId } = await params;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(orderId)) notFound();

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) redirect("/login");
  if (!membership.workspace) redirect("/onboarding");

  const supabase = await createClient();
  const { data: rawOrder, error: orderError } = await supabase
    .from("orders")
    .select("id, order_number, customer_id, status, currency, total_minor, notes, created_by, created_at, updated_at")
    .eq("id", orderId)
    .eq("organisation_id", membership.workspace.id)
    .maybeSingle();

  if (orderError || !rawOrder) notFound();
  const order = rawOrder as unknown as OrderRow;

  const [customerResult, itemsResult] = await Promise.all([
    supabase.from("customers")
      .select("id, name, phone, email")
      .eq("id", order.customer_id)
      .eq("organisation_id", membership.workspace.id)
      .maybeSingle(),
    supabase.from("order_items")
      .select("id, product_id, description, quantity, unit_price_minor, line_total_minor")
      .eq("order_id", order.id)
      .eq("organisation_id", membership.workspace.id)
      .order("created_at", { ascending: true })
  ]);

  const customer = customerResult.data as unknown as CustomerRow | null;
  const items = (itemsResult.data ?? []) as unknown as OrderItemRow[];
  const canViewActivity = ["owner", "admin"].includes(membership.workspace.role);
  const activityResult = canViewActivity
    ? await supabase
        .from("audit_events")
        .select("id, event_type, event_data, actor_id, created_at")
        .eq("organisation_id", membership.workspace.id)
        .eq("entity_type", "order")
        .eq("entity_id", order.id)
        .order("created_at", { ascending: false })
        .limit(30)
    : null;
  const activityEvents = (activityResult?.data ?? []) as unknown as {
    id: string;
    event_type: string;
    event_data: Record<string, unknown> | null;
    actor_id: string | null;
    created_at: string;
  }[];
  const canOperate = operatorRoles.includes(membership.workspace.role);
  const canCancel = managerRoles.includes(membership.workspace.role);
  const allowedStatuses = canOperate
    ? [
        ...(nextTransitions[order.status] ?? []),
        ...(canCancel && !["delivered", "cancelled"].includes(order.status) ? ["cancelled"] : [])
      ]
    : [];
  const currentStep = workflow.indexOf(order.status);
  const currency = order.currency;

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      workspaceSubtitle={`${membership.workspace.base_currency} · ${membership.workspace.role}`}
      isPreview={false}
    >
      <div className="order-detail-back"><Link href="/orders">← Back to orders</Link></div>
      <div className="page-heading order-detail-heading">
        <div>
          <p className="eyebrow">ORDER RECORD · {order.order_number}</p>
          <h1>Order details</h1>
          <p className="page-subtitle">Review the customer request, priced line items, and fulfilment progress.</p>
        </div>
        <span className={`order-status order-status-${order.status}`}>{statusLabels[order.status] ?? order.status}</span>
      </div>

      <section className="panel order-progress-panel">
        <div className="panel-heading"><div><p className="eyebrow">FULFILMENT WORKFLOW</p><h2>Order progress</h2></div><span className="customer-count">Last updated {new Date(order.updated_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}</span></div>
        {order.status === "cancelled" ? (
          <div className="order-cancelled-notice">This order has been cancelled. Its original line items and value remain available for reference.</div>
        ) : (
          <div className="order-progress-steps">
            {workflow.map((step, index) => {
              const complete = currentStep >= 0 && index <= currentStep;
              const current = step === order.status;
              return (
                <div className={`order-progress-step ${complete ? "is-complete" : ""} ${current ? "is-current" : ""}`} key={step}>
                  <span className="order-progress-dot">{complete ? "✓" : index + 1}</span>
                  <span>{statusLabels[step]}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="order-detail-grid">
        <div className="order-detail-main">
          <section className="panel order-detail-panel">
            <div className="panel-heading"><div><p className="eyebrow">ORDER CONTENTS</p><h2>Line items</h2></div><span className="customer-count">{items.length} lines</span></div>
            {itemsResult.error ? (
              <div className="auth-setup" role="alert">Order items could not be loaded. Confirm that the reviewed schema is installed in the development database.</div>
            ) : (
              <div className="orders-table-wrap">
                <table className="orders-table order-detail-table">
                  <thead><tr><th>PRODUCT / DESCRIPTION</th><th>QUANTITY</th><th>UNIT PRICE</th><th>LINE TOTAL</th></tr></thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td><strong>{item.description}</strong><small>Product ref. {item.product_id.slice(0, 8).toUpperCase()}</small></td>
                        <td>{Number(item.quantity).toLocaleString("en-UG", { maximumFractionDigits: 3 })}</td>
                        <td>{formatMinorCurrency(item.unit_price_minor, currency)}</td>
                        <td className="orders-total">{formatMinorCurrency(item.line_total_minor, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {items.length > 0 ? (
                    <tfoot><tr><td colSpan={3}>Order total</td><td className="orders-total">{formatMinorCurrency(order.total_minor, currency)}</td></tr></tfoot>
                  ) : null}
                </table>
                {items.length === 0 ? <div className="inventory-empty">No line items were found for this order.</div> : null}
              </div>
            )}
          </section>

          <section className="panel order-detail-panel order-fulfilment-panel">
            <div className="panel-heading"><div><p className="eyebrow">NEXT ACTION</p><h2>Update fulfilment status</h2></div></div>
            {allowedStatuses.length > 0 ? (
              <OrderStatusForm orderId={order.id} allowedStatuses={allowedStatuses} />
            ) : (
              <p className="order-fulfilment-note">
                {canOperate ? "This order has reached a final status. No more status changes are available." : "Your current workspace role is read-only for order fulfilment."}
              </p>
            )}
          </section>

          {canViewActivity ? (
            <OrderActivityTimeline
              events={activityEvents}
              loadError={Boolean(activityResult?.error)}
            />
          ) : null}
        </div>

        <aside className="order-detail-sidebar">
          <section className="panel order-detail-panel">
            <div className="panel-heading"><div><p className="eyebrow">CUSTOMER</p><h2>Account</h2></div></div>
            {customer ? (
              <div className="order-customer-card">
                <span className="order-customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</span>
                <strong>{customer.name}</strong>
                <span>{customer.phone || "No phone recorded"}</span>
                <span>{customer.email || "No email recorded"}</span>
                <Link href="/customers">Open customer directory →</Link>
              </div>
            ) : <div className="inventory-empty">Customer details are unavailable.</div>}
          </section>

          <section className="panel order-detail-panel">
            <div className="panel-heading"><div><p className="eyebrow">ORDER INFORMATION</p><h2>Summary</h2></div></div>
            <dl className="order-meta-list">
              <div><dt>Reference</dt><dd>{order.order_number}</dd></div>
              <div><dt>Status</dt><dd>{statusLabels[order.status] ?? order.status}</dd></div>
              <div><dt>Currency</dt><dd>{currency}</dd></div>
              <div><dt>Total</dt><dd>{formatMinorCurrency(order.total_minor, currency)}</dd></div>
              <div><dt>Created</dt><dd>{new Date(order.created_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
              <div><dt>Last changed</dt><dd>{new Date(order.updated_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
