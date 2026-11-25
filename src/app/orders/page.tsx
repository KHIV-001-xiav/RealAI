import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { OrderForm } from "@/components/order-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";
import { formatMinorCurrency } from "@/lib/currency";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Orders | XiAV",
  description: "Create and track draft business orders inside your XiAV workspace."
};

type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string;
  status: string;
  currency: string;
  total_minor: number | string;
  created_at: string;
};
type CustomerRow = { id: string; name: string };
type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  selling_price_minor: number | string | null;
};

const statusLabels: Record<string, string> = {
  draft: "Draft",
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  ready: "Ready",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled"
};

export default async function OrdersPage() {
  if (!isSupabaseConfigured()) redirect("/");

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) redirect("/login");
  if (!membership.workspace) redirect("/onboarding");

  const supabase = await createClient();
  const [ordersResult, customersResult, productsResult] = await Promise.all([
    supabase.from("orders")
      .select("id, order_number, customer_id, status, currency, total_minor, created_at")
      .eq("organisation_id", membership.workspace.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("customers")
      .select("id, name")
      .eq("organisation_id", membership.workspace.id)
      .order("name", { ascending: true })
      .limit(1000),
    supabase.from("products")
      .select("id, name, sku, unit, selling_price_minor, is_active")
      .eq("organisation_id", membership.workspace.id)
      .eq("is_active", true)
      .not("selling_price_minor", "is", null)
      .order("name", { ascending: true })
      .limit(500)
  ]);

  const orders = (ordersResult.data ?? []) as unknown as OrderRow[];
  const customers = (customersResult.data ?? []) as unknown as CustomerRow[];
  const products = (productsResult.data ?? []) as unknown as ProductRow[];
  const customerById = new Map(customers.map((customer) => [customer.id, customer.name]));
  const canCreateOrders = ["owner", "admin", "manager", "staff"].includes(membership.workspace.role);
  const hasLoadError = Boolean(ordersResult.error || customersResult.error || productsResult.error);
  const openOrders = orders.filter((order) => !["delivered", "cancelled"].includes(order.status)).length;
  const draftOrders = orders.filter((order) => order.status === "draft").length;
  const currency = membership.workspace.base_currency;

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      workspaceSubtitle={`${currency} · ${membership.workspace.role}`}
      isPreview={false}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPERATIONS · SALES FLOW</p>
          <h1>Orders</h1>
          <p className="page-subtitle">Turn customer requests into priced draft orders, with every line recorded against your product catalogue.</p>
        </div>
        <span className="status-badge status-foundation">Order foundation</span>
      </div>

      <div className="inventory-metric-grid">
        <div className="inventory-metric"><span>Orders shown</span><strong>{orders.length}</strong><small>Latest 100 in this workspace</small></div>
        <div className="inventory-metric"><span>Open orders</span><strong>{openOrders}</strong><small>Not yet delivered or cancelled</small></div>
        <div className="inventory-metric inventory-metric-warning"><span>Draft orders</span><strong>{draftOrders}</strong><small>Awaiting review and confirmation</small></div>
      </div>

      {hasLoadError ? (
        <div className="auth-setup" role="alert">Some order-related records could not be loaded. Confirm that the reviewed XiAV schema is installed in the development database.</div>
      ) : null}

      <div className="orders-layout">
        <section className="panel orders-list-panel">
          <div className="panel-heading"><div><p className="eyebrow">WORKSPACE ACTIVITY</p><h2>Recent orders</h2></div><span className="customer-count">{orders.length} shown</span></div>
          {orders.length > 0 ? (
            <div className="orders-table-wrap">
              <table className="orders-table">
                <thead><tr><th>ORDER</th><th>CUSTOMER</th><th>STATUS</th><th>TOTAL</th><th>CREATED</th></tr></thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td><Link className="order-number-link" href={`/orders/${order.id}`}><strong>{order.order_number}</strong><small>View order details →</small></Link></td>
                      <td>{customerById.get(order.customer_id) ?? "Customer unavailable"}</td>
                      <td><span className={`order-status order-status-${order.status}`}>{statusLabels[order.status] ?? order.status}</span></td>
                      <td className="orders-total">{formatMinorCurrency(order.total_minor, order.currency)}</td>
                      <td>{new Date(order.created_at).toLocaleDateString("en-UG", { day: "2-digit", month: "short", year: "numeric" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="product-limit-note">Open an order to review its line items and move it through the controlled fulfilment status sequence. Payment recording is not yet connected.</p>
            </div>
          ) : (
            <div className="inventory-empty">
              No orders yet. Create the first draft after adding a customer and products with selling prices.
              <p><Link className="inventory-link" href="/customers">Customers</Link> · <Link className="inventory-link" href="/products">Products</Link></p>
            </div>
          )}
        </section>

        <section className="panel order-create-panel">
          <div className="panel-heading"><div><p className="eyebrow">NEW SALES RECORD</p><h2>Create a draft</h2></div></div>
          {!canCreateOrders ? (
            <div className="auth-setup" role="status">Your workspace role is read-only for order creation. Ask an owner, admin, manager, or staff member.</div>
          ) : customers.length === 0 ? (
            <div className="inventory-empty">Add a customer before creating an order. <Link className="inventory-link" href="/customers">Open customers →</Link></div>
          ) : products.length === 0 ? (
            <div className="inventory-empty">Add an active product and set its selling price first. <Link className="inventory-link" href="/products">Open products →</Link></div>
          ) : (
            <OrderForm customers={customers} products={products.filter((product): product is ProductRow & { selling_price_minor: number | string } => product.selling_price_minor !== null)} currency={currency} />
          )}
        </section>
      </div>
    </AppShell>
  );
}
