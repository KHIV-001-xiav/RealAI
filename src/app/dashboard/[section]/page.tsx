import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { BusinessModuleView } from "@/components/business-module-view";
import { CommandCentre } from "@/components/command-centre";
import { MarketingAgent } from "@/components/marketing-agent";
import { MarketIntelligence } from "@/components/market-intelligence";
import { StorefrontSettings } from "@/components/storefront-settings";
import { StorefrontOrderQueue, type StorefrontOrderRequest } from "@/components/storefront-order-queue";
import { ApprovalsInbox, type ApprovalInboxItem } from "@/components/approvals-inbox";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";
import { canDecideApprovals } from "@/lib/approvals/payloads";

export const dynamic = "force-dynamic";

type Membership = { organization_id: string; role: string };
type Workspace = { id: string; name: string; slug: string; default_currency: string; role: string };
type StorefrontSetting = { organization_id: string; store_slug: string; store_name: string; description: string; whatsapp_phone: string | null; currency: string; is_published: boolean };
type Customer = {
  id: string; organization_id: string; name: string; business_name: string | null;
  phone: string | null; email: string | null; notes: string | null; is_active: boolean; created_at: string;
};
type ProductRow = {
  id: string; organization_id: string; name: string; sku: string; category: string | null;
  unit: string; cost_price: number | null; selling_price: number; reorder_level: number; is_active: boolean; image_path: string | null;
};
type OrderRow = {
  id: string; organization_id: string; order_number: string; customer_id: string | null;
  status: string; payment_status: string; total_amount: number; currency: string; created_at: string;
};
type OrderItemRow = {
  order_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
};
type StorefrontOrderRequestRow = Omit<StorefrontOrderRequest, "workspace_name">;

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
      .in("id", organizationIds)
      .eq("is_archived", false);
    const roleById = new Map(memberships.map((entry) => [entry.organization_id, entry.role]));
    workspaces = (data ?? []).map((row) => ({
      ...row,
      role: roleById.get(row.id) ?? "member",
    }));
  }

  const activeOrganizationIds = workspaces.map((workspace) => workspace.id);

  const [customerResult, productResult, orderResult, stockSnapshot] = await Promise.all([
    activeOrganizationIds.length > 0
      ? supabase.from("customers").select("id,organization_id,name,business_name,phone,email,notes,is_active,created_at").in("organization_id", activeOrganizationIds).order("created_at", { ascending: false }).limit(500)
      : Promise.resolve({ data: [], error: null }),
    activeOrganizationIds.length > 0
      ? supabase.from("products").select("id,organization_id,name,sku,category,unit,cost_price,selling_price,reorder_level,is_active,image_path").in("organization_id", activeOrganizationIds).eq("is_active", true).order("name", { ascending: true }).limit(500)
      : Promise.resolve({ data: [], error: null }),
    activeOrganizationIds.length > 0
      ? supabase.from("orders").select("id,organization_id,order_number,customer_id,status,payment_status,total_amount,currency,created_at").in("organization_id", activeOrganizationIds).order("created_at", { ascending: false }).limit(500)
      : Promise.resolve({ data: [], error: null }),
    activeOrganizationIds.length > 0
      ? loadStockQuantities({ supabase, organizationIds: activeOrganizationIds }).catch(() => ({
          quantities: new Map<string, number>(),
          complete: false,
          movementCount: 0,
        }))
      : Promise.resolve({ quantities: new Map<string, number>(), complete: true, movementCount: 0 }),
  ]);

  const { data: storefrontRows } = section === "storefront" && activeOrganizationIds.length > 0
    ? await supabase
        .from("storefront_settings")
        .select("organization_id,store_slug,store_name,description,whatsapp_phone,currency,is_published")
        .in("organization_id", activeOrganizationIds)
    : { data: [] };
  const storefrontSettings = (storefrontRows ?? []) as StorefrontSetting[];
  const { data: storefrontRequestRows, error: storefrontRequestError } =
    section === "orders" && activeOrganizationIds.length > 0
      ? await supabase
          .from("storefront_order_requests")
          .select("id,organization_id,request_number,customer_name,customer_phone,customer_note,items,estimated_total,currency,status,order_id,created_at")
          .in("organization_id", activeOrganizationIds)
          .order("created_at", { ascending: false })
          .limit(200)
      : { data: [], error: null };


  const customers = (customerResult.data ?? []) as Customer[];
  const productRows = (productResult.data ?? []) as ProductRow[];
  const orderRows = (orderResult.data ?? []) as OrderRow[];
  const orderIds = orderRows.map((order) => order.id);
  const { data: orderItemRows } = orderIds.length > 0
    ? await supabase
        .from("order_items")
        .select("order_id,product_name_snapshot,quantity,unit_price")
        .in("organization_id", activeOrganizationIds)
        .in("order_id", orderIds)
        .order("created_at", { ascending: true })
    : { data: [] };
  const orderItems = (orderItemRows ?? []) as OrderItemRow[];
  const orderLinesById = new Map<string, OrderItemRow[]>();
  for (const item of orderItems) {
    const current = orderLinesById.get(item.order_id) ?? [];
    current.push(item);
    orderLinesById.set(item.order_id, current);
  }
  const stockByProduct = stockSnapshot.quantities;
  const stockLoadFailed = !stockSnapshot.complete;

  const workspaceById = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  const workspaceLabelById = new Map(workspaces.map((workspace) => [
    workspace.id,
    `${workspace.name} · ${workspace.default_currency} · ${workspace.slug}`,
  ]));
  const agentProducts = productRows.map((product) => ({
    id: product.id,
    organization_id: product.organization_id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    image_path: product.image_path,
    workspace_name: workspaceLabelById.get(product.organization_id) ?? "Business workspace",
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

  let approvalUnavailable = false;
  let pendingApprovals: ApprovalInboxItem[] = [];
  let approvalHistory: ApprovalInboxItem[] = [];
  if (section === "approvals" && activeOrganizationIds.length > 0) {
    const { data: approvalRows, error: approvalError } = await supabase
      .from("approval_requests")
      .select("id,organization_id,action_type,status,title,explanation,created_at,decided_at,result")
      .in("organization_id", activeOrganizationIds)
      .order("created_at", { ascending: false })
      .limit(80);
    if (approvalError) {
      approvalUnavailable = true;
    } else {
      const roleById = new Map(workspaces.map((workspace) => [workspace.id, workspace.role]));
      const items = ((approvalRows ?? []) as Array<Omit<ApprovalInboxItem, "workspace_name" | "can_decide">>).map((row) => ({
        ...row,
        result: row.result && typeof row.result === "object" ? row.result as { message?: string } : null,
        workspace_name: workspaceById.get(row.organization_id)?.name ?? "Business workspace",
        can_decide: canDecideApprovals(roleById.get(row.organization_id) ?? ""),
      }));
      pendingApprovals = items.filter((item) => item.status === "pending");
      approvalHistory = items.filter((item) => item.status !== "pending");
    }
  } else if (section === "approvals") {
    approvalUnavailable = false;
  }

  return (
    <DashboardShell email={email} displayName={displayName} activeSection={section}>
      {section === "customers" && (
        <BusinessModuleView section="customers" workspaces={workspaces} customers={customers} products={products} orders={orders} />
      )}
      {section === "inventory" && (
        <BusinessModuleView section="inventory" workspaces={workspaces} customers={customers} products={products} orders={orders} stockLoadFailed={stockLoadFailed} />
      )}
      {section === "orders" && (
        <StorefrontOrderQueue
          requests={storefrontRequests}
          loadError={Boolean(storefrontRequestError)}
        />
      )}
      {section === "orders" && (
        <BusinessModuleView section="orders" workspaces={workspaces} customers={customers} products={products} orders={orders} />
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
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: `${workspace.name} · ${workspace.default_currency} · ${workspace.slug}` }))}
            products={agentProducts}
          />
          <MarketIntelligence
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: `${workspace.name} · ${workspace.default_currency} · ${workspace.slug}` }))}
          />
          <MarketingAgent
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: `${workspace.name} · ${workspace.default_currency} · ${workspace.slug}` }))}
            products={agentProducts}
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
              <p className="muted">XiAV can prepare work. You decide what is allowed to change.</p>
            </div>
          </div>
          <div className="approval-explainer">
            <div className="approval-explainer-icon">✓</div>
            <div>
              <h2>Important actions wait for you</h2>
              <p>Agents can read records immediately. Creating customers, products, orders, stock receipts and confirming sales stay pending until an owner, admin or manager approves them. XiAV never claims success until the database confirms the change.</p>
            </div>
          </div>
          <ApprovalsInbox
            pending={pendingApprovals}
            history={approvalHistory}
            unavailable={approvalUnavailable}
          />
          <div className="approval-rule-grid">
            <article className="approval-rule-card">
              <span className="module-status module-status-warning">Not enabled</span>
              <h3>Payments and external actions</h3>
              <p>XiAV cannot move money, send WhatsApp messages or place supplier orders. Recording a payment status only notes what you already received.</p>
            </article>
          </div>
        </section>
      )}
    </DashboardShell>
  );
}
