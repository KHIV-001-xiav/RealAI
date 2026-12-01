import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DataTable } from "@/components/data-table";
import { formatCurrency } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export const metadata: Metadata = { title: "Sales" };

const columns = [
  { key: "order_number", label: "Order" },
  { key: "customer", label: "Customer" },
  { key: "date", label: "Created" },
  { key: "status", label: "Order status", display: "status" },
  { key: "paymentStatus", label: "Payment", display: "status" },
  { key: "total_amount", label: "Order value", display: "currency" }
] as const;

const statusLabels: Record<string, string> = {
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

export default async function SalesPage() {
  const { supabase, userId, workspace } = await getWorkspaceContext();
  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  const [{ data: orders, error: ordersError }, { data: customers, error: customersError }] = await Promise.all([
    supabase
      .from("orders")
      .select("id,order_number,customer_id,status,payment_status,currency,total_amount,created_at")
      .eq("organization_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(250),
    supabase
      .from("customers")
      .select("id,name,business_name")
      .eq("organization_id", workspace.id)
      .limit(1000)
  ]);

  const customerById = new Map((customers ?? []).map((customer) => [customer.id, customer]));
  const records = orders ?? [];
  const activeOrders = records.filter((order) => ["draft", "confirmed", "processing"].includes(order.status));
  const fulfilmentOrders = records.filter((order) => ["confirmed", "processing", "fulfilled"].includes(order.status));
  const recordedOrderValue = fulfilmentOrders.reduce((sum, order) => sum + Number(order.total_amount), 0);
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const year = todayParts.find((part) => part.type === "year")?.value ?? "unknown";
  const month = todayParts.find((part) => part.type === "month")?.value ?? "01";
  const day = todayParts.find((part) => part.type === "day")?.value ?? "01";
  const todayStart = new Date(`${year}-${month}-${day}T00:00:00+03:00`);
  const todayOrderCount = records.filter((order) => new Date(order.created_at) >= todayStart).length;

  const rows = records.map((order) => {
    const customer = order.customer_id ? customerById.get(order.customer_id) : null;
    return {
      ...order,
      customer: customer ? (customer.business_name || customer.name) : "Walk-in / unlinked",
      date: new Intl.DateTimeFormat("en-UG", {
        dateStyle: "medium", timeZone: "Africa/Kampala"
      }).format(new Date(order.created_at)),
      status: statusLabels[order.status] ?? order.status,
      statusTone: order.status === "fulfilled" ? "success" : order.status === "cancelled" ? "warning" : "info",
      paymentStatus: paymentLabels[order.payment_status] ?? order.payment_status,
      paymentStatusTone: order.payment_status === "paid" ? "success" : order.payment_status === "unpaid" ? "warning" : "info",
      total_amount: Number(order.total_amount)
    };
  });

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">REVENUE WORKSPACE · {workspace.name.toUpperCase()}</p>
          <h1>Sales</h1>
          <p className="page-lede">Track real orders, customers and recorded order value from this business workspace.</p>
        </div>
        <Link className="button button--primary" href="/orders">Create an order</Link>
      </section>

      {(ordersError || customersError) && (
        <p className="auth-message auth-message--error" role="alert">
          Some sales records could not be loaded. Refresh the page and try again.
        </p>
      )}

      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card">
          <span className="metric-label">Orders recorded</span>
          <p className="metric-value">{records.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Latest 250 workspace orders</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Open orders</span>
          <p className="metric-value">{activeOrders.length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Draft, confirmed or processing</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Orders today</span>
          <p className="metric-value">{todayOrderCount.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Based on Uganda local date</p>
        </article>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">RECORDED SALES</p><h2>Confirmed and fulfilled order value</h2></div>
          <span className="panel-kicker">LIVE WORKSPACE DATA</span>
        </div>
        <p className="metric-value">{formatCurrency(recordedOrderValue, workspace.default_currency)}</p>
        <p className="metric-foot">Sum of confirmed, processing and fulfilled order totals in the latest 250 records. This is order value, not verified cash received.</p>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">LIVE SALES REGISTER</p><h2>Recent orders</h2></div>
          <span className="panel-kicker">DATABASE RECORDS</span>
        </div>
        {rows.length > 0
          ? <DataTable rows={rows} columns={columns} rowKey="id" currency={workspace.default_currency} searchPlaceholder="Search order or customer..." />
          : <div className="operations-empty"><strong>No sales orders yet</strong><span>Create your first order in the Orders workspace. It will appear here automatically.</span></div>}
      </section>

      <p className="assistant-safety-note">
        Sales Worker automation is not yet connected to a lead inbox or messaging channel. This page reports actual workspace orders only.
      </p>
    </div>
  );
}
