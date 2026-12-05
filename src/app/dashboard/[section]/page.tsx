import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { DashboardShell } from "@/components/dashboard-shell";
import { BusinessModuleView } from "@/components/business-module-view";
import { CommandCentre } from "@/components/command-centre";
import { StorefrontSettings } from "@/components/storefront-settings";
import { StorefrontOrderQueue, type StorefrontOrderRequest } from "@/components/storefront-order-queue";
import { BusinessNetworkPanel, type BuyerMatchCard, type SupplierDemandCard } from "@/components/business-network-panel";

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
  unit: string; selling_price: number; reorder_level: number; image_path: string | null; is_active: boolean;
};
type OrderRow = {
  id: string; organization_id: string; order_number: string; customer_id: string | null;
  trade_agreement_id: string | null;
  status: string; payment_status: string; total_amount: number; currency: string; created_at: string;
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
  id: string; organization_id: string; product_id: string; product_name: string;
  product_category: string; product_unit: string; available_quantity: number;
  minimum_order_quantity: number; asking_price: number; currency: string;
  lead_time_days: number; is_active: boolean;
};
type DemandRequestRow = {
  id: string; title: string; description: string; category: string; quantity: number;
  unit: string; max_unit_price: number | null; currency: string; country_code: string;
  district: string; city: string; needed_by: string | null; status: "open" | "closed";
  created_at: string;
};
type DemandMatchRow = {
  id: string; demand_id: string; listing_id: string; organization_id: string;
  match_score: number; match_reasons: string[]; created_at: string;
};
type SupplierOfferRow = {
  id: string; demand_match_id: string; demand_id: string; listing_id: string;
  organization_id: string; offered_quantity: number; unit_price: number; currency: string;
  lead_time_days: number; notes: string; status: "sent" | "withdrawn"; created_at: string;
};
type NetworkNotificationRow = {
  id: string;
  event_type: "demand_matched" | "supplier_quotation_received" | "trade_agreement_update";
  title: string;
  message: string;
  demand_id: string;
  match_id: string | null;
  offer_id: string | null;
  trade_agreement_id: string | null;
  read_at: string | null;
  created_at: string;
};

type TradeAgreementRow = {
  id: string;
  agreement_number: string;
  order_number: string | null;
  demand_id: string;
  demand_match_id: string;
  offer_id: string;
  listing_id: string;
  supplier_organization_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit: string;
  unit_price: number;
  currency: string;
  lead_time_days: number;
  status: "awaiting_supplier" | "awaiting_buyer" | "confirmed" | "dispatched" | "completed" | "supplier_declined" | "buyer_cancelled" | "supplier_cancelled";
  buyer_note: string;
  supplier_note: string;
  created_at: string;
  updated_at: string;
  supplier_responded_at: string | null;
  buyer_confirmed_at: string | null;
  dispatched_at: string | null;
  received_at: string | null;
};

const allowedSections = ["customers", "inventory", "orders", "ai-team", "approvals", "storefront", "network"];

async function loadAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown | null }>,
): Promise<{ rows: T[]; error: unknown | null }> {
  const rows: T[] = [];
  const pageSize = 500;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);
    if (error) return { rows: [], error };

    const pageRows = data ?? [];
    rows.push(...pageRows);
    if (pageRows.length < pageSize) return { rows, error: null };
  }
}

export default async function DashboardModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams?: Promise<{ saved?: string; error?: string; demand?: string }>;
}) {
  const { section } = await params;
  const query = await (searchParams ?? Promise.resolve({ saved: undefined, error: undefined, demand: undefined }));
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
  const membershipOrganizationIds = memberships.map((entry) => entry.organization_id);
  let workspaces: Workspace[] = [];

  if (membershipOrganizationIds.length > 0) {
    const { data } = await supabase
      .from("organizations")
      .select("id,name,slug,default_currency")
      .in("id", membershipOrganizationIds)
      .eq("is_archived", false);
    const roleById = new Map(memberships.map((entry) => [entry.organization_id, entry.role]));
    workspaces = (data ?? []).map((row) => ({
      ...row,
      role: roleById.get(row.id) ?? "member",
    }));
  }

  const organizationIds = workspaces.map((workspace) => workspace.id);
  const [customerResult, productResult, orderResult] = await Promise.all([
    organizationIds.length > 0
      ? loadAllRows<Customer>((from, to) => supabase
          .from("customers")
          .select("id,organization_id,name,business_name,phone,email,is_active,created_at")
          .in("organization_id", organizationIds)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to))
      : Promise.resolve({ rows: [], error: null }),
    organizationIds.length > 0
      ? loadAllRows<ProductRow>((from, to) => supabase
          .from("products")
          .select("id,organization_id,name,sku,category,unit,selling_price,reorder_level,image_path,is_active")
          .in("organization_id", organizationIds)
          .eq("is_active", true)
          .order("name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to))
      : Promise.resolve({ rows: [], error: null }),
    organizationIds.length > 0
      ? loadAllRows<OrderRow>((from, to) => supabase
          .from("orders")
          .select("id,organization_id,order_number,customer_id,trade_agreement_id,status,payment_status,total_amount,currency,created_at")
          .in("organization_id", organizationIds)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to))
      : Promise.resolve({ rows: [], error: null }),
  ]);
  const customerLoadFailed = Boolean(customerResult.error);
  const productLoadFailed = Boolean(productResult.error);
  const ordersLoadFailed = Boolean(orderResult.error);

  // REST responses are capped. Read the full stock ledger in stable pages so
  // on-hand quantities remain correct when a business has many movements.
  const movementRows: Array<{ product_id: string; quantity_delta: number | string }> = [];
  let movementLoadFailed = false;
  const inventoryProductIds = productResult.rows.map((product) => product.id);
  if (section === "inventory" && organizationIds.length > 0 && inventoryProductIds.length > 0) {
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("stock_movements")
        .select("id,product_id,quantity_delta,created_at")
        .in("organization_id", organizationIds)
        .in("product_id", inventoryProductIds)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        movementLoadFailed = true;
        break;
      }
      const pageRows = data ?? [];
      movementRows.push(...pageRows);
      if (pageRows.length < pageSize) break;
    }
  }
  const inventoryLoadFailed = section === "inventory" &&
    (productLoadFailed || movementLoadFailed);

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


  const customers = customerResult.rows;
  const productRows = productResult.rows;
  const orderRows = orderResult.rows;
  const orderIds = orderRows.map((order) => order.id);
  const orderItemRows: OrderItemRow[] = [];
  let orderItemsLoadFailed = false;
  if (section === "orders" && orderIds.length > 0) {
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("order_items")
        .select("id,created_at,order_id,product_name_snapshot,quantity,unit_price")
        .in("organization_id", organizationIds)
        .in("order_id", orderIds)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        orderItemsLoadFailed = true;
        break;
      }
      const pageRows = data ?? [];
      orderItemRows.push(...pageRows);
      if (pageRows.length < pageSize) break;
    }
  }
  const orderItems = orderItemRows;
  const orderLinesById = new Map<string, OrderItemRow[]>();
  for (const item of orderItems) {
    const current = orderLinesById.get(item.order_id) ?? [];
    current.push(item);
    orderLinesById.set(item.order_id, current);
  }
  const stockByProduct = new Map<string, number>();
  for (const movement of movementRows) {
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

  const { data: ownDemandRows } = section === "network"
    ? await supabase.rpc("list_my_demand_requests")
    : { data: [] };
  const { data: notificationRows } = section === "network"
    ? await supabase
        .from("network_notifications")
        .select("id,event_type,title,message,demand_id,match_id,offer_id,trade_agreement_id,read_at,created_at")
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [] };
  const networkNotifications = (notificationRows ?? []) as NetworkNotificationRow[];
  const buyerDemandRows = (ownDemandRows ?? []) as DemandRequestRow[];
  const buyerDemandIds = buyerDemandRows.map((demand) => demand.id);

  const [buyerMatchResult, supplierMatchResult, ownNetworkProfileResult, ownSupplyListingResult] =
    section === "network"
      ? await Promise.all([
          buyerDemandIds.length > 0
            ? supabase.from("demand_matches")
                .select("id,demand_id,listing_id,organization_id,match_score,match_reasons,created_at")
                .in("demand_id", buyerDemandIds)
            : Promise.resolve({ data: [], error: null }),
          organizationIds.length > 0
            ? supabase.from("demand_matches")
                .select("id,demand_id,listing_id,organization_id,match_score,match_reasons,created_at")
                .in("organization_id", organizationIds)
            : Promise.resolve({ data: [], error: null }),
          organizationIds.length > 0
            ? supabase.from("business_network_profiles")
                .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand")
                .in("organization_id", organizationIds)
            : Promise.resolve({ data: [], error: null }),
          organizationIds.length > 0
            ? supabase.from("business_supply_listings")
                .select("id,organization_id,product_id,product_name,product_category,product_unit,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active")
                .in("organization_id", organizationIds)
                .order("created_at", { ascending: false })
            : Promise.resolve({ data: [], error: null }),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
        ];

  const buyerMatchRows = (buyerMatchResult.data ?? []) as DemandMatchRow[];
  const supplierMatchRows = (supplierMatchResult.data ?? []) as DemandMatchRow[];
  const allMatchRows = Array.from(new Map(
    [...buyerMatchRows, ...supplierMatchRows].map((match) => [match.id, match]),
  ).values());
  const allMatchIds = allMatchRows.map((match) => match.id);
  const allListingIds = Array.from(new Set(allMatchRows.map((match) => match.listing_id)));
  const allMatchedOrganizationIds = Array.from(new Set(allMatchRows.map((match) => match.organization_id)));
  const supplierDemandIds = Array.from(new Set(
    supplierMatchRows.map((match) => match.demand_id).filter((id) => !buyerDemandIds.includes(id)),
  ));

  const [matchedListingResult, matchedProfileResult, supplierDemandResult, supplierOfferResult, tradeAgreementResult] =
    section === "network"
      ? await Promise.all([
          allListingIds.length > 0
            ? supabase.from("business_supply_listings")
                .select("id,organization_id,product_id,product_name,product_category,product_unit,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active")
                .in("id", allListingIds)
            : Promise.resolve({ data: [], error: null }),
          allMatchedOrganizationIds.length > 0
            ? supabase.from("business_network_profiles")
                .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand")
                .in("organization_id", allMatchedOrganizationIds)
            : Promise.resolve({ data: [], error: null }),
          supplierDemandIds.length > 0
            ? supabase.from("demand_requests")
                .select("id,title,description,category,quantity,unit,max_unit_price,currency,country_code,district,city,needed_by,status,created_at")
                .in("id", supplierDemandIds)
            : Promise.resolve({ data: [], error: null }),
          allMatchIds.length > 0
            ? supabase.from("supplier_offers")
                .select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at")
                .in("demand_match_id", allMatchIds)
            : Promise.resolve({ data: [], error: null }),
          allMatchIds.length > 0
            ? supabase.from("trade_agreements")
                .select("id,agreement_number,order_number,demand_id,demand_match_id,offer_id,listing_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,created_at,updated_at,supplier_responded_at,buyer_confirmed_at,dispatched_at,received_at")
                .in("demand_match_id", allMatchIds)
            : Promise.resolve({ data: [], error: null }),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
        ];

  const networkProfiles = [
    ...((ownNetworkProfileResult.data ?? []) as NetworkProfileRow[]),
    ...((matchedProfileResult.data ?? []) as NetworkProfileRow[]),
  ];
  const profileByOrganization = new Map(networkProfiles.map((profile) => [profile.organization_id, profile]));
  const networkListings = Array.from(new Map(
    [
      ...((ownSupplyListingResult.data ?? []) as SupplyListingRow[]),
      ...((matchedListingResult.data ?? []) as SupplyListingRow[]),
    ].map((listing) => [listing.id, listing]),
  ).values());
  const listingById = new Map(networkListings.map((listing) => [listing.id, listing]));
  const offers = (supplierOfferResult.data ?? []) as SupplierOfferRow[];
  const offerByMatchId = new Map(offers.map((offer) => [offer.demand_match_id, offer]));
  const tradeAgreements = (tradeAgreementResult.data ?? []) as TradeAgreementRow[];
  const agreementByMatchId = new Map(tradeAgreements.map((agreement) => [agreement.demand_match_id, agreement]));
  const buyerMatchCards: BuyerMatchCard[] = buyerMatchRows.flatMap((match) => {
    const listing = listingById.get(match.listing_id);
    const profile = profileByOrganization.get(match.organization_id);
    const agreement = agreementByMatchId.get(match.id) ?? null;
    if (!listing || !profile) return [];
    if (!agreement && (!listing.is_active || !profile.is_published || !profile.accepts_demand)) return [];
    const offer = offerByMatchId.get(match.id) ?? null;
    return [{
      id: match.id,
      demand_id: match.demand_id,
      listing_id: match.listing_id,
      organization_id: match.organization_id,
      match_score: Number(match.match_score),
      match_reasons: Array.isArray(match.match_reasons) ? match.match_reasons : [],
      product_name: listing.product_name,
      product_category: listing.product_category,
      product_unit: listing.product_unit,
      available_quantity: Number(listing.available_quantity),
      minimum_order_quantity: Number(listing.minimum_order_quantity),
      asking_price: Number(listing.asking_price),
      currency: listing.currency,
      lead_time_days: Number(listing.lead_time_days),
      business_name: profile.public_name,
      city: profile.city,
      district: profile.district,
      about: profile.about,
      offer,
      agreement,
    }];
  });
  const supplierDemandById = new Map(
    ((supplierDemandResult.data ?? []) as DemandRequestRow[]).map((demand) => [demand.id, demand]),
  );
  const supplierDemandCards: SupplierDemandCard[] = supplierMatchRows.flatMap((match) => {
    const demand = supplierDemandById.get(match.demand_id);
    const listing = listingById.get(match.listing_id);
    const agreement = agreementByMatchId.get(match.id) ?? null;
    if (!demand || (!agreement && demand.status !== "open") || !listing || (!agreement && !listing.is_active)) return [];
    const role = workspaceById.get(match.organization_id)?.role ?? "viewer";
    return [{
      match_id: match.id,
      organization_id: match.organization_id,
      listing_id: match.listing_id,
      product_name: listing.product_name,
      product_unit: listing.product_unit,
      available_quantity: Number(listing.available_quantity),
      minimum_order_quantity: Number(listing.minimum_order_quantity),
      asking_price: Number(listing.asking_price),
      currency: listing.currency,
      match_score: Number(match.match_score),
      match_reasons: Array.isArray(match.match_reasons) ? match.match_reasons : [],
      demand,
      offer: offerByMatchId.get(match.id) ?? null,
      agreement,
      can_submit: ["owner", "admin", "manager", "staff"].includes(role),
      can_manage: ["owner", "admin", "manager"].includes(role),
    }];
  });
  const displayName =
    profileResult.data?.display_name ||
    (email.includes("@") ? email.split("@")[0] : email);

  return (
    <DashboardShell email={email} displayName={displayName} activeSection={section}>
      {section === "customers" && (
        customerLoadFailed ? (
          <section className="module-page" role="alert">
            <div className="module-page-heading">
              <div>
                <p className="eyebrow">BUSINESS OPERATIONS</p>
                <h1>Customers could not be loaded</h1>
                <p className="muted">XiAV could not read the complete customer register. Refresh before adding or reconciling customer records.</p>
              </div>
            </div>
            <a className="button button-secondary" href="/dashboard/customers">Try again</a>
          </section>
        ) : (
          <BusinessModuleView section="customers" workspaces={workspaces} customers={customers} products={products} orders={orders} />
        )
      )}
      {section === "inventory" && (
        inventoryLoadFailed ? (
          <section className="module-page" role="alert">
            <div className="module-page-heading">
              <div>
                <p className="eyebrow">BUSINESS OPERATIONS</p>
                <h1>Inventory could not be loaded</h1>
                <p className="muted">XiAV could not read the product catalogue or the complete stock ledger. It is safer to show an error than to display missing quantities as zero.</p>
              </div>
            </div>
            <a className="button button-secondary" href="/dashboard/inventory">Try again</a>
          </section>
        ) : (
          <BusinessModuleView section="inventory" workspaces={workspaces} customers={customers} products={products} orders={orders} />
        )
      )}
      {section === "orders" && (
        <StorefrontOrderQueue
          requests={storefrontRequests}
          loadError={Boolean(storefrontRequestError)}
        />
      )}
      {section === "orders" && (
        ordersLoadFailed ? (
          <section className="module-page" role="alert">
            <div className="module-page-heading">
              <div>
                <p className="eyebrow">BUSINESS OPERATIONS</p>
                <h1>Orders could not be loaded</h1>
                <p className="muted">XiAV could not read the complete order register. Refresh before creating or reconciling orders.</p>
              </div>
            </div>
            <a className="button button-secondary" href="/dashboard/orders">Try again</a>
          </section>
        ) : (
          <>
            {orderItemsLoadFailed && <p className="inline-notice error-notice" role="alert">Some order line details could not be loaded. Refresh before reconciling these orders.</p>}
            {customerLoadFailed && <p className="inline-notice error-notice" role="alert">The customer register could not be loaded, so the order form may not show customer choices.</p>}
            {productLoadFailed && <p className="inline-notice error-notice" role="alert">The product catalogue could not be loaded, so product selection and new order creation are temporarily unavailable.</p>}
            <BusinessModuleView section="orders" workspaces={workspaces} customers={customers} products={products} orders={orders} />
          </>
        )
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
          {productLoadFailed && <p className="inline-notice error-notice" role="alert">The full product catalogue could not be loaded. Refresh before using product-specific voice actions.</p>}
          <CommandCentre
            workspaces={workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }))}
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
      {section === "network" && (
        <>
          {productLoadFailed && <p className="inline-notice error-notice" role="alert">The product catalogue could not be loaded, so supplier listings may be incomplete. Refresh before changing supply listings.</p>}
          <BusinessNetworkPanel
          workspaces={workspaces}
          profiles={networkProfiles}
          products={products.map((product) => ({
            id: product.id,
            organization_id: product.organization_id,
            name: product.name,
            category: product.category,
            unit: product.unit,
            selling_price: Number(product.selling_price),
          }))}
          listings={networkListings}
          demands={buyerDemandRows}
          buyerMatches={buyerMatchCards}
          supplierDemands={supplierDemandCards}
          notifications={networkNotifications}
          saved={query.saved}
          error={query.error}
          focusedDemandId={query.demand}
          />
        </>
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
