import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { BusinessModuleView } from "@/components/business-module-view";
import { CommandCentre } from "@/components/command-centre";
import { StorefrontSettings } from "@/components/storefront-settings";
import { StorefrontOrderQueue, type StorefrontOrderRequest } from "@/components/storefront-order-queue";

export const dynamic = "force-dynamic";

type Membership = { organization_id: string; role: string };
type Workspace = { id: string; name: string; slug: string; default_currency: string; role: string };
type StorefrontSetting = { organization_id: string; store_slug: string; store_name: string; description: string; whatsapp_phone: string | null; currency: string; is_published: boolean };
type Customer = {
  id: string; organization_id: string; name: string; business_name: string | null;
  phone: string | null; email: string | null; is_active: boolean; created_at: string;
};
type ProductRow = {
  id: string; organization_id: string; name: string; sku: string; category: string | null;
  unit: string; cost_price: number | null; selling_price: number; reorder_level: number; is_active: boolean;
};
type OrderRow = {
  id: string; organization_id: string; order_number: string; customer_id: string | null;
  status: string; payment_status: string; total_amount: number; currency: string; created_at: string;
};
type OrderItemRow = {
  id: string;
  order_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
  created_at: string;
};
type StorefrontOrderRequestRow = Omit<StorefrontOrderRequest, "workspace_name">;

type PagedRows<T> = { rows: T[]; complete: boolean };
const QUERY_PAGE_SIZE = 1_000;
const MAX_MODULE_ROWS = 10_000;

async function readAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: unknown }>,
): Promise<PagedRows<T>> {
  const rows: T[] = [];
  for (let from = 0; from <= MAX_MODULE_ROWS; from += QUERY_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + QUERY_PAGE_SIZE - 1);
    if (error) return { rows, complete: false };

    const page = data ?? [];
    if (rows.length + page.length > MAX_MODULE_ROWS) {
      rows.push(...page.slice(0, MAX_MODULE_ROWS - rows.length));
      return { rows, complete: false };
    }
    rows.push(...page);
    if (page.length < QUERY_PAGE_SIZE) return { rows, complete: true };
  }

  return { rows: [], complete: false };
}

const allowedSections = ["customers", "inventory", "orders", "ai-team", "approvals", "storefront"];

export default async function DashboardModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams?: Promise<{ saved?: string; error?: string }>;
}) {
  const { section } = await params;
  const query = await (searchParams ?? Promise.resolve({ saved: undefined, error: undefined }));
  if (!allowedSections.includes(section)) notFound();
  if (!isSupabaseConfigured()) redirect("/");

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) redirect("/login");

  const userId = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "Signed-in account";
  const [profileResult, membershipResult] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("organization_members").select("organization_id, role").eq("user_id", userId).order("created_at", { ascending: true }),
  ]);

  const memberships = (membershipResult.data ?? []) as Membership[];
  const organizationIds = memberships.map((entry) => entry.organization_id);
  let workspaces: Workspace[] = [];

  if (organizationIds.length > 0) {
    const { data } = await supabase
      .from("organizations")
      .select("id,name,slug,default_currency")
      .in("id", organizationIds);
    const roleById = new Map(memberships.map((entry) => [entry.organization_id, entry.role]));
    workspaces = (data ?? []).map((row) => ({
      ...row,
      role: roleById.get(row.id) ?? "member",
    }));
  }

  const needsCustomers = section === "customers" || section === "orders";
  const needsProducts = section === "inventory" || section === "orders" || section === "ai-team";
  const needsOrders = section === "orders";
  const needsMovements = section === "inventory";

  const [customerRead, productRead, orderResult, movementRead] = await Promise.all([
    needsCustomers && organizationIds.length > 0
      ? readAllPages<Customer>(async (from, to) => {
          const result = await supabase
            .from("customers")
            .select("id,organization_id,name,business_name,phone,email,is_active,created_at")
            .in("organization_id", organizationIds)
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to);
          return { data: result.data as Customer[] | null, error: result.error };
        })
      : Promise.resolve({ rows: [], complete: true }),
    needsProducts && organizationIds.length > 0
      ? readAllPages<ProductRow>(async (from, to) => {
          const result = await supabase
            .from("products")
            .select("id,organization_id,name,sku,category,unit,cost_price,selling_price,reorder_level,is_active")
            .in("organization_id", organizationIds)
            .eq("is_active", true)
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);
          return { data: result.data as ProductRow[] | null, error: result.error };
        })
      : Promise.resolve({ rows: [], complete: true }),
    needsOrders && organizationIds.length > 0
      ? supabase
          .from("orders")
          .select("id,organization_id,order_number,customer_id,status,payment_status,total_amount,currency,created_at")
          .in("organization_id", organizationIds)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .limit(500)
      : Promise.resolve({ data: [], error: null }),
    needsMovements && organizationIds.length > 0
      ? readAllPages<{ product_id: string; quantity_delta: number }>(async (from, to) => {
          const result = await supabase
            .from("stock_movements")
            .select("product_id,quantity_delta")
            .in("organization_id", organizationIds)
            .order("id", { ascending: true })
            .range(from, to);
          return {
            data: result.data as { product_id: string; quantity_delta: number }[] | null,
            error: result.error,
          };
        })
      : Promise.resolve({ rows: [], complete: true }),
  ]);

  const { data: storefrontRows } = section === "storefront" && organizationIds.length > 0
    ? await supabase
        .from("storefront_settings")
        .select("organization_id,store_slug,store_name,description,whatsapp_phone,currency,is_published")
        .in("organization_id", organizationIds)
    : { data: [] };
  const storefrontSettings = (storefrontRows ?? []) as StorefrontSetting[];
  const { data: storefrontRequestRows, error: storefrontRequestError } =
    section === "orders" && organizationIds.length > 0
      ? await supabase
          .from("storefront_order_requests")
          .select("id,organization_id,request_number,customer_name,customer_phone,customer_note,items,estimated_total,currency,status,order_id,created_at")
          .in("organization_id", organizationIds)
          .order("created_at", { ascending: false })
          .limit(200)
      : { data: [], error: null };


  const customers = customerRead.rows;
  const productRows = productRead.rows;
  const orderRows = (orderResult.data ?? []) as OrderRow[];
  const inventoryDataComplete = productRead.complete && movementRead.complete;
  const orderIds = orderRows.map((order) => order.id);
  const orderItemsRead = section === "orders" && orderIds.length > 0
    ? await readAllPages<OrderItemRow>(async (from, to) => {
        const result = await supabase
          .from("order_items")
          .select("id,order_id,product_name_snapshot,quantity,unit_price,created_at")
          .in("organization_id", organizationIds)
          .in("order_id", orderIds)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
        return { data: result.data as OrderItemRow[] | null, error: result.error };
      })
    : { rows: [], complete: true };
  const orderItems = orderItemsRead.rows;
  const customersDataComplete = customerRead.complete;
  const productsDataComplete = productRead.complete;
  const ordersDataComplete = Boolean(!orderResult.error && customerRead.complete && productRead.complete && orderItemsRead.complete);
  const orderLinesById = new Map<string, OrderItemRow[]>();
  for (const item of orderItems) {
    const current = orderLinesById.get(item.order_id) ?? [];
    current.push(item);
    orderLinesById.set(item.order_id, current);
  }
  const stockByProduct = new Map<string, number>();
  for (const movement of movementRead.rows) {
    stockByProduct.set(movement.product_id, (stockByProduct.get(movement.product_id) ?? 0) + Number(movement.quantity_delta));
  }

  const workspaceById = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  const agentProducts = productRows.map((product) => ({
    id: product.id,
    organization_id: product.organization_id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    workspace_name: workspaceById.get(product.organization_id)?.name ?? "Business workspace",
  }));
  const products = productRows.map((product) => ({
    ...product,
    quantity: stockByProduct.get(product.id) ?? 0,
    workspace_name: workspaceById.get(product.organization_id)?.name ?? "Business workspace",
    currency: workspaceById.get(product.organization_id)?.default_currency ?? "UGX",
  }));
  const customerNameById = new Map(customers.map((customer) => [customer.id, customer.name]));
  const orders = orderRows.map((order) => ({
    ...order,
    customer_name: order.customer_id ? customerNameById.get(order.customer_id) ?? "Customer record" : "",
    lines: (orderLinesById.get(order.id) ?? []).map((item) => ({
      product_name_snapshot: item.product_name_snapshot,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
    })),
  }));
  const storefrontRequests = ((storefrontRequestRows ?? []) as StorefrontOrderRequestRow[]).map((request) => ({
    ...request,
    items: Array.isArray(request.items) ? request.items : [],
    workspace_name: workspaceById.get(request.organization_id)?.name ?? "Business workspace",
  }));
  const displayName =
    profileResult.data?.display_name ||
    (email.includes("@") ? email.split("@")[0] : email);

  return (
    <DashboardShell email={email} displayName={displayName} activeSection={section}>
      {section === "customers" && (
        <BusinessModuleView section="customers" workspaces={workspaces} customers={customers} products={products} orders={orders} customersDataComplete={customersDataComplete} />
      )}
      {section === "inventory" && (
        <BusinessModuleView section="inventory" workspaces={workspaces} customers={customers} products={products} orders={orders} inventoryDataComplete={inventoryDataComplete} />
      )}
      {section === "orders" && (
        <StorefrontOrderQueue
          requests={storefrontRequests}
          loadError={Boolean(storefrontRequestError)}
        />
      )}
      {section === "orders" && (
        <BusinessModuleView section="orders" workspaces={workspaces} customers={customers} products={products} orders={orders} ordersDataComplete={ordersDataComplete} />
      )}
      {section === "ai-team" && (
        <section className="module-page ai-team-module-page">
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">XIAV SPECIALISTS</p>
              <h1>Your AI team</h1>
              <p className="muted">Voice-first business commands, live workspace reads and guarded actions.</p>
            </div>
          </div>
          <CommandCentre
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }))}
            products={agentProducts}
            productsComplete={productsDataComplete}
          />
        </section>
      )}
      {section === "storefront" && (
        <StorefrontSettings
          workspaces={workspaces}
          settings={storefrontSettings}
          saved={query.saved === "1"}
          error={query.error}
        />
      )}
      {section === "approvals" && (
        <section className="module-page">
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">CONTROL & SECURITY</p>
              <h1>Approvals</h1>
              <p className="muted">Review how XiAV asks permission before changing business records.</p>
            </div>
          </div>
          <div className="approval-explainer">
            <div className="approval-explainer-icon">✓</div>
            <div>
              <h2>Human approval is required for write actions</h2>
              <p>Customer creation and received-stock recording are presented for review before the database is changed. You must press the confirmation button for each action.</p>
            </div>
          </div>
          <div className="approval-rule-grid">
            <article className="approval-rule-card">
              <span className="module-status module-status-active">Approval required</span>
              <h3>Create a customer</h3>
              <p>Review the name, contact details and target workspace before saving.</p>
              <a href="/dashboard/customers">Open Customers →</a>
            </article>
            <article className="approval-rule-card">
              <span className="module-status module-status-active">Approval required</span>
              <h3>Record received stock</h3>
              <p>Review the product, unit, quantity and workspace. Only record goods that have physically arrived.</p>
              <a href="/dashboard/inventory">Open Inventory →</a>
            </article>
            <article className="approval-rule-card">
              <span className="module-status module-status-warning">Not enabled</span>
              <h3>Payments and external actions</h3>
              <p>Payments, supplier orders and external messages are not enabled. XiAV cannot move money or send messages in this version.</p>
            </article>
          </div>
          <p className="module-helper">This version uses confirmation at the moment an action is requested. A persistent multi-user approval queue is not yet available because the current database does not contain an approval-request table.</p>
        </section>
      )}
    </DashboardShell>
  );
}
