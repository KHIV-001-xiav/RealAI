import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DataTable } from "@/components/data-table";
import { formatCurrency } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export const metadata: Metadata = { title: "Finance" };

const columns = [
  { key: "order_number", label: "Order reference" },
  { key: "date", label: "Created" },
  { key: "status", label: "Order status", display: "status" },
  { key: "paymentStatus", label: "Recorded payment status", display: "status" },
  { key: "total_amount", label: "Full order value", display: "currency" }
] as const;

const orderStatusLabels: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  processing: "Processing",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled"
};

const paymentLabels: Record<string, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
  paid: "Paid",
  refunded: "Refunded",
  under_review: "Under review"
};

export default async function FinancePage() {
  const { supabase, userId, workspace } = await getWorkspaceContext();
  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  const { data, error } = await supabase
    .from("orders")
    .select("id,order_number,status,payment_status,currency,total_amount,created_at")
    .eq("organization_id", workspace.id)
    .order("created_at", { ascending: false })
    .limit(500);

  const orders = data ?? [];
  const paidOrders = orders.filter((order) => order.payment_status === "paid");
  const unpaidOrders = orders.filter((order) => order.payment_status === "unpaid");
  const partialOrders = orders.filter((order) => order.payment_status === "partially_paid");
  const reviewOrders = orders.filter((order) => order.payment_status === "under_review");
  const refundedOrders = orders.filter((order) => order.payment_status === "refunded");

  const paidOrderValue = paidOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);
  const unpaidOrderValue = unpaidOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);
  const partialOrderValue = partialOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);
  const refundedOrderValue = refundedOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);

  const rows = orders.map((order) => ({
    ...order,
    date: new Intl.DateTimeFormat("en-UG", {
      dateStyle: "medium",
      timeZone: "Africa/Kampala"
    }).format(new Date(order.created_at)),
    status: orderStatusLabels[order.status] ?? order.status,
    statusTone: order.status === "fulfilled" ? "success" : order.status === "cancelled" ? "warning" : "info",
    paymentStatus: paymentLabels[order.payment_status] ?? order.payment_status,
    paymentStatusTone: order.payment_status === "paid" ? "success" : order.payment_status === "unpaid" ? "warning" : "info",
    total_amount: Number(order.total_amount)
  }));

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">FINANCIAL VISIBILITY · {workspace.name.toUpperCase()}</p>
          <h1>Finance</h1>
          <p className="page-lede">Review recorded payment statuses on real orders in your business workspace.</p>
        </div>
        <Link className="button button--primary" href="/orders">Open orders</Link>
      </section>

      {error && (
        <p className="auth-message auth-message--error" role="alert">
          Payment records could not be loaded. Refresh the page and try again.
        </p>
      )}

      <div className="demo-notice">
        <span className="demo-dot" />
        <span>
          These figures come from payment-status fields recorded on orders. XiAV is not yet connected to MTN MoMo,
          Airtel Money, a bank, payment gateway or accounting statement, so these are not independently verified receipts or balances.
        </span>
      </div>

      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card">
          <span className="metric-label">Orders marked paid</span>
          <p className="metric-value">{paidOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Full order value: {formatCurrency(paidOrderValue, workspace.default_currency)}</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Orders marked unpaid</span>
          <p className="metric-value">{unpaidOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Full order value: {formatCurrency(unpaidOrderValue, workspace.default_currency)}</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Payment status under review</span>
          <p className="metric-value">{reviewOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Requires a human check</p>
        </article>
      </section>

      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card">
          <span className="metric-label">Partially paid</span>
          <p className="metric-value">{partialOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Full order value: {formatCurrency(partialOrderValue, workspace.default_currency)} (remaining balance is not recorded)</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Refund status</span>
          <p className="metric-value">{refundedOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Full order value marked refunded: {formatCurrency(refundedOrderValue, workspace.default_currency)}</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Orders reviewed</span>
          <p className="metric-value">{orders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Latest 500 workspace orders</p>
        </article>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">PAYMENT STATUS REGISTER</p><h2>Recent order payment records</h2></div>
          <span className="panel-kicker">LIVE DATABASE RECORDS</span>
        </div>
        {rows.length > 0
          ? <DataTable rows={rows} columns={columns} rowKey="id" currency={workspace.default_currency} searchPlaceholder="Search order or payment status..." />
          : <div className="operations-empty"><strong>No order payment records yet</strong><span>As orders are created, their recorded payment statuses will appear here.</span></div>}
      </section>

      <section className="worker-principle">
        <div className="worker-principle-icon"><span className="finance-symbol">!</span></div>
        <div>
          <strong>Reconciliation before automation.</strong>
          <p>
            XiAV can currently report the payment statuses recorded on orders. It cannot yet compare these with bank
            or mobile-money statements, confirm actual settlement, or initiate payments, refunds or lending decisions.
          </p>
        </div>
      </section>
    </div>
  );
}
