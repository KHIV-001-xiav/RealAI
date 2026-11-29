import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { DataTable } from "@/components/data-table";
import { OrderForm } from "@/components/order-form";
import { getWorkspaceContext } from "@/lib/supabase/workspace";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };

type OrdersPageProps = {
  searchParams: Promise<{ created?: string; order?: string; error?: string }>;
};

const writableRoles = ["owner", "admin", "manager", "staff"];

const errorMessages: Record<string, string> = {
  details: "Check the order details, note length and request key, then try again.",
  lines: "Add between 1 and 50 valid product lines. Quantities must be positive and use no more than three decimal places.",
  permission: "Your workspace role does not allow creating orders.",
  customer: "Choose an active customer from this workspace, or leave the customer unassigned.",
  product: "One of the selected products is no longer active. Refresh the page and review the order.",
  save: "XiAV could not save this order. Please review the details and try again."
};

const columns = [
  { key: "order_number", label: "Order reference" },
  { key: "customer", label: "Customer" },
  { key: "items", label: "Items" },
  { key: "date", label: "Created" },
  { key: "status", label: "Status", display: "status" },
  { key: "paymentStatus", label: "Payment", display: "status" },
  { key: "total_amount", label: "Total", display: "currency" }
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

export default async function OrdersPage({ searchParams }: OrdersPageProps) {
  const params = await searchParams;
  const { supabase, userId, workspace, role } = await getWorkspaceContext();

  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  const [
    { data: orders, error: ordersError },
    { data: customers, error: customersError },
    { data: products, error: productsError },
    { data: movements, error: movementsError }
  ] = await Promise.all([
    supabase.from("orders")
      .select("id, order_number, customer_id, status, payment_status, currency, total_amount, created_at")
      .eq("organization_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(250),
    supabase.from("customers")
      .select("id, name, business_name, is_active")
      .eq("organization_id", workspace.id)
      .order("name", { ascending: true })
      .limit(1000),
    supabase.from("products")
      .select("id, sku, name, unit, selling_price, is_active")
      .eq("organization_id", workspace.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(1000),
    supabase.from("stock_movements")
      .select("product_id, quantity_delta")
      .eq("organization_id", workspace.id)
      .limit(10000)
  ]);

  const orderIds = (orders ?? []).map((order) => order.id);
  const { data: orderItems, error: itemsError } = orderIds.length
    ? await supabase.from("order_items")
        .select("order_id, quantity, product_name_snapshot")
        .eq("organization_id", workspace.id)
        .in("order_id", orderIds)
        .limit(5000)
    : { data: [], error: null };

  const stockByProduct = new Map<string, number>();
  for (const movement of movements ?? []) {
    stockByProduct.set(
      movement.product_id,
      (stockByProduct.get(movement.product_id) ?? 0) + Number(movement.quantity_delta)
    );
  }

  const customerById = new Map((customers ?? []).map((customer) => [customer.id, customer]));
  const itemSummaryByOrder = new Map<string, { lines: number; quantity: number }>();
  for (const item of orderItems ?? []) {
    const summary = itemSummaryByOrder.get(item.order_id) ?? { lines: 0, quantity: 0 };
    summary.lines += 1;
    summary.quantity += Number(item.quantity);
    itemSummaryByOrder.set(item.order_id, summary);
  }

  const rows = (orders ?? []).map((order) => {
    const customer = order.customer_id ? customerById.get(order.customer_id) : null;
    const itemSummary = itemSummaryByOrder.get(order.id) ?? { lines: 0, quantity: 0 };
    const statusTone = order.status === "fulfilled" ? "success" : order.status === "cancelled" ? "warning" : "info";
    const paymentStatusTone = order.payment_status === "paid" ? "success" : order.payment_status === "unpaid" ? "warning" : "info";
    return {
      ...order,
      customer: customer ? (customer.business_name || customer.name) : "Walk-in / unlinked",
      items: `${itemSummary.lines} line${itemSummary.lines === 1 ? "" : "s"} · ${itemSummary.quantity.toLocaleString("en-UG", { maximumFractionDigits: 3 })} units`,
      date: new Intl.DateTimeFormat("en-UG", {
        dateStyle: "medium",
        timeZone: "Africa/Kampala"
      }).format(new Date(order.created_at)),
      status: statusLabels[order.status] ?? order.status,
      statusTone,
      paymentStatus: paymentLabels[order.payment_status] ?? order.payment_status,
      paymentStatusTone,
      total_amount: Number(order.total_amount)
    };
  });

  const draftCount = (orders ?? []).filter((order) => order.status === "draft").length;
  const openCount = (orders ?? []).filter((order) => ["draft", "confirmed", "processing"].includes(order.status)).length;
  const totalRecorded = (orders ?? []).reduce((sum, order) => sum + Number(order.total_amount), 0);
  const canCreateOrders = writableRoles.includes(role ?? "");
  const pageHasErrors = ordersError || customersError || productsError || movementsError || itemsError;

  const formProducts = (products ?? []).map((product) => ({
    id: product.id,
    sku: product.sku,
    name: product.name,
    unit: product.unit,
    sellingPrice: Number(product.selling_price),
    stock: stockByProduct.get(product.id) ?? 0
  }));
  const formCustomers = (customers ?? [])
    .filter((customer) => customer.is_active)
    .map((customer) => ({
      id: customer.id,
      name: customer.name,
      businessName: customer.business_name
    }));

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">CORE OPERATIONS · {workspace.name.toUpperCase()}</p>
          <h1>Orders</h1>
          <p className="page-lede">Create and track real customer orders in your business workspace.</p>
        </div>
        <span className="count-chip">{(orders ?? []).length} recent orders</span>
      </section>

      {params.created && (
        <p className="auth-message auth-message--success" role="status">
          Draft order {params.order ? `${params.order} ` : ""}was saved successfully.
        </p>
      )}
      {params.error && (
        <p className="auth-message auth-message--error" role="alert">
          {errorMessages[params.error] ?? "Something went wrong. Please try again."}
        </p>
      )}
      {pageHasErrors && (
        <p className="auth-message auth-message--error" role="alert">
          Some order or catalogue records could not be loaded. Refresh the page and try again.
        </p>
      )}

      <section className="metrics-grid metrics-grid--three">
        <article className="metric-card">
          <span className="metric-label">Orders recorded</span>
          <p className="metric-value">{(orders ?? []).length.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Latest 250 orders in this workspace</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Open orders</span>
          <p className="metric-value">{openCount.toLocaleString("en-UG")}</p>
          <p className="metric-foot">Draft, confirmed or processing</p>
        </article>
        <article className="metric-card">
          <span className="metric-label">Recorded order value</span>
          <p className="metric-value">{formatCurrency(totalRecorded, workspace.default_currency)}</p>
          <p className="metric-foot">Across the latest loaded orders</p>
        </article>
      </section>

      {canCreateOrders ? (
        <section className="panel">
          <div className="panel-heading">
            <div><p className="eyebrow">NEW BUSINESS TRANSACTION</p><h2>Create an order</h2></div>
            <span className="panel-kicker">SAVED ATOMICALLY</span>
          </div>
          <OrderForm
            products={formProducts}
            customers={formCustomers}
            currency={workspace.default_currency}
            requestKey={randomUUID()}
          />
        </section>
      ) : (
        <p className="auth-message auth-message--error" role="status">Your workspace role is read-only for order creation.</p>
      )}

      <section className="panel">
        <div className="panel-heading">
          <div><p className="eyebrow">LIVE ORDER REGISTER</p><h2>Recent orders</h2></div>
          <span className="panel-kicker">DATABASE RECORDS</span>
        </div>
        {rows.length > 0
          ? <DataTable rows={rows} columns={columns} rowKey="id" currency={workspace.default_currency} searchPlaceholder="Search order, customer or status..." />
          : <div className="operations-empty"><strong>No orders recorded yet</strong><span>Create your first draft order above. It will appear here with its items, customer and calculated total.</span></div>}
      </section>

      <p className="assistant-safety-note">
        Draft orders capture intent and catalogue prices. They do not deduct stock, collect payment or send anything to customers.
      </p>
    </div>
  );
}
