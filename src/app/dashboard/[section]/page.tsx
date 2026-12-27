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
import { resolveCurrency } from "@/lib/money/currency";
import { PhotoListingForm } from "@/components/photo-listing-form";
import { OrdersLoopList } from "@/components/orders-loop-list";
import { ShopLoopManager } from "@/components/shop-loop-manager";
import { WholesaleTradeNetwork } from "@/components/wholesale-trade-network";
import type { OrderLoopInfo } from "@/components/order-loop-panel";
import { getRequestMessages } from "@/lib/i18n/server";
import { preferredPersonName } from "@/lib/profile/prefs";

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
  receipt_token?: string | null; track_token?: string | null; receipt_sent_at?: string | null;
  buyer_confirmed_at?: string | null; auto_completed_at?: string | null;
  dropoff_latitude?: number | null; dropoff_longitude?: number | null;
};
type OrderItemRow = {
  order_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
};
type StorefrontOrderRequestRow = Omit<StorefrontOrderRequest, "workspace_name">;
type NetworkProfileRow = {
  organization_id: string; public_name: string; about: string; country_code: string;
  district: string; city: string; operating_areas: string[]; is_published: boolean; accepts_demand: boolean;
};
type SupplyListingRow = {
  id: string; organization_id: string; product_id: string; available_quantity: number | string;
  minimum_order_quantity: number | string; asking_price: number | string; currency: string;
  lead_time_days: number; is_active: boolean; product_name: string; product_category: string; product_unit: string;
};
type NetworkMatchRow = { id: string; demand_id: string; listing_id: string; organization_id: string; match_score: number; match_reasons: string[] };
type NetworkDemandRow = {
  id: string; title: string; description: string; category: string; quantity: number | string;
  unit: string; max_unit_price: number | string | null; currency: string; district: string; city: string;
  needed_by: string | null; status: string; created_at: string;
};
type NetworkOfferRow = {
  id: string; demand_match_id: string; demand_id: string; listing_id: string; organization_id: string;
  offered_quantity: number | string; unit_price: number | string; currency: string;
  lead_time_days: number; notes: string; status: string; created_at: string;
};
type NetworkAgreementRow = {
  id: string; agreement_number: string; demand_id: string; demand_match_id: string; offer_id: string;
  supplier_organization_id: string; product_name_snapshot: string; quantity: number | string;
  unit: string; unit_price: number | string; currency: string; lead_time_days: number;
  status: string; buyer_note: string; supplier_note: string; created_at: string;
};

const allowedSections = ["customers", "inventory", "orders", "ai-team", "approvals", "storefront", "riders", "suppliers", "supplies", "trade-network"];

export default async function DashboardModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams?: Promise<{ saved?: string; error?: string; say?: string }>;
}) {
  const { section } = await params;
  const query = await (searchParams ?? Promise.resolve({ saved: undefined, error: undefined, say: undefined }));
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
      default_currency: resolveCurrency(row.default_currency),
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
      ? supabase.from("orders").select("id,organization_id,order_number,customer_id,status,payment_status,total_amount,currency,created_at,receipt_token,track_token,receipt_sent_at,buyer_confirmed_at,auto_completed_at,dropoff_latitude,dropoff_longitude").in("organization_id", activeOrganizationIds).order("created_at", { ascending: false }).limit(500)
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
  let orderRows = (orderResult.data ?? []) as OrderRow[];
  if (orderResult.error && activeOrganizationIds.length > 0) {
    const fallbackOrders = await supabase.from("orders").select("id,organization_id,order_number,customer_id,status,payment_status,total_amount,currency,created_at").in("organization_id", activeOrganizationIds).order("created_at", { ascending: false }).limit(500);
    orderRows = (fallbackOrders.data ?? []) as OrderRow[];
  }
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
    workspace.name,
  ]));
  const agentProducts = productRows.map((product) => ({
    id: product.id,
    organization_id: product.organization_id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    image_path: product.image_path,
    workspace_name: workspaceLabelById.get(product.organization_id) ?? "My business",
  }));
  const products = productRows.map((product) => ({
    ...product,
    quantity: stockByProduct.get(product.id) ?? 0,
    workspace_name: workspaceById.get(product.organization_id)?.name ?? "Business workspace",
    currency: resolveCurrency(workspaceById.get(product.organization_id)?.default_currency),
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

  let networkProfiles: NetworkProfileRow[] = [];
  let supplyListings: SupplyListingRow[] = [];
  let networkMatches: NetworkMatchRow[] = [];
  let matchedDemands: NetworkDemandRow[] = [];
  let buyerDemands: NetworkDemandRow[] = [];
  let supplierOffers: NetworkOfferRow[] = [];
  let tradeAgreements: NetworkAgreementRow[] = [];
  let tradeNetworkLoadError = false;

  if (section === "trade-network" && activeOrganizationIds.length > 0) {
    const [
      profileQuery, listingQuery, matchQuery, buyerDemandQuery,
      supplierOfferQuery, agreementQuery,
    ] = await Promise.all([
      supabase.from("business_network_profiles")
        .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand")
        .in("organization_id", activeOrganizationIds),
      supabase.from("business_supply_listings")
        .select("id,organization_id,product_id,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active,product_name,product_category,product_unit")
        .in("organization_id", activeOrganizationIds)
        .order("created_at", { ascending: false }).limit(300),
      supabase.from("demand_matches")
        .select("id,demand_id,listing_id,organization_id,match_score,match_reasons")
        .in("organization_id", activeOrganizationIds)
        .order("created_at", { ascending: false }).limit(200),
      supabase.rpc("list_my_demand_requests"),
      supabase.from("supplier_offers")
        .select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at")
        .in("organization_id", activeOrganizationIds)
        .order("created_at", { ascending: false }).limit(300),
      supabase.from("trade_agreements")
        .select("id,agreement_number,demand_id,demand_match_id,offer_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,created_at")
        .order("created_at", { ascending: false }).limit(200),
    ]);

    if (profileQuery.error || listingQuery.error || matchQuery.error ||
        buyerDemandQuery.error || supplierOfferQuery.error || agreementQuery.error) {
      tradeNetworkLoadError = true;
    } else {
      networkProfiles = (profileQuery.data ?? []) as NetworkProfileRow[];
      supplyListings = (listingQuery.data ?? []) as SupplyListingRow[];
      networkMatches = (matchQuery.data ?? []) as NetworkMatchRow[];
      buyerDemands = (buyerDemandQuery.data ?? []) as NetworkDemandRow[];
      supplierOffers = (supplierOfferQuery.data ?? []) as NetworkOfferRow[];
      tradeAgreements = (agreementQuery.data ?? []) as NetworkAgreementRow[];

      const demandIds = Array.from(new Set([
        ...networkMatches.map((match) => match.demand_id),
        ...buyerDemands.map((demand) => demand.id),
      ]));
      if (demandIds.length > 0) {
        const demandQuery = await supabase.from("demand_requests")
          .select("id,title,description,category,quantity,unit,max_unit_price,currency,district,city,needed_by,status,created_at")
          .in("id", demandIds);
        if (demandQuery.error) tradeNetworkLoadError = true;
        else matchedDemands = (demandQuery.data ?? []) as NetworkDemandRow[];
      }

      const buyerDemandIds = buyerDemands.map((demand) => demand.id);
      if (buyerDemandIds.length > 0) {
        const buyerOfferQuery = await supabase.from("supplier_offers")
          .select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at")
          .in("demand_id", buyerDemandIds)
          .order("created_at", { ascending: false }).limit(300);
        if (buyerOfferQuery.error) tradeNetworkLoadError = true;
        else {
          const mergedOffers = new Map(supplierOffers.map((offer) => [offer.id, offer]));
          for (const offer of (buyerOfferQuery.data ?? []) as NetworkOfferRow[]) mergedOffers.set(offer.id, offer);
          supplierOffers = Array.from(mergedOffers.values());
        }
      }

      const externalSupplierIds = Array.from(new Set(
        supplierOffers.map((offer) => offer.organization_id).filter((id) => !activeOrganizationIds.includes(id)),
      ));
      if (externalSupplierIds.length > 0) {
        const externalProfiles = await supabase.from("business_network_profiles")
          .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand")
          .in("organization_id", externalSupplierIds)
          .eq("is_published", true);
        if (externalProfiles.error) tradeNetworkLoadError = true;
        else {
          const mergedProfiles = new Map(networkProfiles.map((profile) => [profile.organization_id, profile]));
          for (const profile of (externalProfiles.data ?? []) as NetworkProfileRow[]) mergedProfiles.set(profile.organization_id, profile);
          networkProfiles = Array.from(mergedProfiles.values());
        }
      }
    }
  }
  const displayName = preferredPersonName(profileResult.data?.display_name, email);
  const { messages } = await getRequestMessages();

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
        result: row.result && typeof row.result === "object" ? row.result as { message?: string; paymentUrl?: string } : null,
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
      {section === "orders" && (
        <OrdersLoopList orders={orders.map((order) => {
          const customer = customers.find((row) => row.id === order.customer_id);
          return {
            id: order.id,
            order_number: order.order_number,
            status: order.status,
            receipt_token: order.receipt_token ?? null,
            track_token: order.track_token ?? null,
            receipt_sent_at: order.receipt_sent_at ?? null,
            buyer_confirmed_at: order.buyer_confirmed_at ?? null,
            auto_completed_at: order.auto_completed_at ?? null,
            customer_phone: customer?.phone ?? null,
            customer_email: customer?.email ?? null,
            delivery_status: null,
            dropoff_latitude: order.dropoff_latitude ?? null,
            dropoff_longitude: order.dropoff_longitude ?? null,
          } satisfies OrderLoopInfo;
        })} />
      )}
      {section === "ai-team" && (
        <section className="module-page ai-team-module-page">
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">{messages.talk.eyebrow}</p>
              <h1>{messages.talk.title}</h1>
              <p className="muted">{messages.talk.help}</p>
            </div>
          </div>
          <CommandCentre
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name, role: workspace.role }))}
            products={agentProducts}
            initialCommand={typeof query.say === "string" ? query.say : ""}
          />
          <MarketIntelligence
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }))}
          />
          <MarketingAgent
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }))}
            products={agentProducts}
          />
        </section>
      )}
      {section === "storefront" && (
        <>
          <PhotoListingForm workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }))} />
          <StorefrontSettings
            workspaces={workspaces}
            settings={storefrontSettings}
            saved={query.saved === "1"}
            error={query.error}
          />
        </>
      )}
      {section === "trade-network" && (
        <WholesaleTradeNetwork
          workspaces={workspaces}
          products={products}
          profiles={networkProfiles}
          listings={supplyListings}
          matches={networkMatches}
          matchedDemands={matchedDemands}
          supplierOffers={supplierOffers}
          buyerDemands={buyerDemands}
          agreements={tradeAgreements}
          stockLoadFailed={stockLoadFailed}
          loadError={tradeNetworkLoadError}
          saved={typeof query.saved === "string" ? query.saved : undefined}
          error={typeof query.error === "string" ? query.error : undefined}
        />
      )}
      {(section === "riders" || section === "suppliers" || section === "supplies") && (
        <ShopLoopSection
          mode={section}
          workspaces={workspaces}
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            organization_id: product.organization_id,
            reorder_level: product.reorder_level,
          }))}
          organizationIds={activeOrganizationIds}
        />
      )}
      {section === "approvals" && (
        <section className="module-page">
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">{messages.approvals.eyebrow}</p>
              <h1>{messages.approvals.title}</h1>
              <p className="muted">{messages.approvals.help}</p>
            </div>
          </div>
          <div className="approval-explainer">
            <div className="approval-explainer-icon">✓</div>
            <div>
              <h2>{messages.approvals.waitTitle}</h2>
              <p>{messages.approvals.waitHelp}</p>
            </div>
          </div>
          <ApprovalsInbox
            pending={pendingApprovals}
            history={approvalHistory}
            unavailable={approvalUnavailable}
          />
          <div className="approval-rule-grid">
            <article className="approval-rule-card">
              <span className="module-status module-status-warning">{messages.approvals.notEnabled}</span>
              <h3>{messages.approvals.moneyMessages}</h3>
              <p>{messages.approvals.moneyHelp}</p>
            </article>
          </div>
        </section>
      )}
    </DashboardShell>
  );
}

async function ShopLoopSection({
  mode,
  workspaces,
  products,
  organizationIds,
}: {
  mode: "riders" | "suppliers" | "supplies";
  workspaces: Workspace[];
  products: Array<{ id: string; name: string; organization_id: string; reorder_level: number }>;
  organizationIds: string[];
}) {
  const supabase = await createClient();
  const [supplierResult, riderResult, poResult] = organizationIds.length > 0
    ? await Promise.all([
        supabase.from("shop_suppliers").select("id,organization_id,name,phone,whatsapp,email,supplies_what,usual_price,lead_time_days,kind").in("organization_id", organizationIds).eq("is_active", true).order("name"),
        supabase.from("delivery_riders").select("id,organization_id,name,phone,area_landmark,latitude,longitude").in("organization_id", organizationIds).eq("is_active", true).order("name"),
        supabase.from("purchase_orders").select("id,organization_id,po_number,status,product_name_snapshot,quantity,unit_snapshot,public_token").in("organization_id", organizationIds).order("created_at", { ascending: false }).limit(100),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  return (
    <ShopLoopManager
      mode={mode}
      workspaces={workspaces}
      products={products}
      suppliers={(supplierResult.data ?? []) as never}
      riders={(riderResult.data ?? []) as never}
      purchaseOrders={(poResult.data ?? []) as never}
    />
  );
}
