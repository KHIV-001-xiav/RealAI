"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { resolveCurrency } from "@/lib/money/currency";
import { loadStockQuantities } from "@/lib/inventory/stock-quantities";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MANAGERS = ["owner", "admin", "manager"] as const;

function value(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function fail(code: string): never {
  redirect("/dashboard/trade-network?error=" + encodeURIComponent(code));
}

async function signedInClient() {
  if (!isSupabaseConfigured()) fail("not-configured");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string" || !userId) redirect("/login");
  return { supabase, userId };
}

async function managerWorkspace(organizationId: string) {
  if (!UUID.test(organizationId)) fail("invalid-workspace");
  const { supabase, userId } = await signedInClient();
  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (membershipError || !membership) fail("workspace-access");
  if (!MANAGERS.includes(membership.role as typeof MANAGERS[number])) fail("role");
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("country_code,default_currency,is_archived")
    .eq("id", organizationId)
    .maybeSingle();
  if (organizationError || !organization) fail("workspace-access");
  if (organization.is_archived) fail("workspace-archived");
  return { supabase, userId, organization };
}

function numberValue(raw: string): number | null {
  if (!raw || !/^\d+(?:\.\d{1,3})?$/.test(raw)) return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}

function complete(code: string) {
  revalidatePath("/dashboard/trade-network");
  revalidatePath("/dashboard");
  redirect("/dashboard/trade-network?saved=" + encodeURIComponent(code));
}

export async function saveNetworkProfile(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const publicName = value(formData, "public_name");
  const about = value(formData, "about");
  const district = value(formData, "district");
  const city = value(formData, "city");
  const isPublished = value(formData, "is_published") === "true";
  const acceptsDemand = value(formData, "accepts_demand") === "true";

  if (publicName.length < 2 || publicName.length > 120 ||
      about.length > 700 || district.length < 2 || district.length > 100 ||
      city.length < 2 || city.length > 100) {
    fail("invalid-profile");
  }

  const { supabase, organization } = await managerWorkspace(organizationId);
  const { error } = await supabase.from("business_network_profiles").upsert({
    organization_id: organizationId,
    public_name: publicName,
    about,
    country_code: (organization.country_code || "UG").toUpperCase(),
    district,
    city,
    operating_areas: [district, city],
    is_published: isPublished,
    accepts_demand: acceptsDemand,
    updated_at: new Date().toISOString(),
  }, { onConflict: "organization_id" });

  if (error) fail(error.code === "42501" ? "role" : "profile-save");
  complete("profile");
}

export async function saveSupplyListing(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const productId = value(formData, "product_id");
  const available = numberValue(value(formData, "available_quantity"));
  const minimum = numberValue(value(formData, "minimum_order_quantity"));
  const askingPrice = numberValue(value(formData, "asking_price"));
  const leadTime = Number(value(formData, "lead_time_days"));
  const isActive = value(formData, "is_active") !== "false";

  if (!UUID.test(productId) || available === null || minimum === null ||
      askingPrice === null || available <= 0 || minimum <= 0 ||
      minimum > available || askingPrice < 0 || !Number.isInteger(leadTime) ||
      leadTime < 0 || leadTime > 365 || available > 1_000_000_000) {
    fail("invalid-listing");
  }

  const { supabase, organization } = await managerWorkspace(organizationId);
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id,organization_id,name,category,unit,is_active")
    .eq("id", productId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (productError || !product || !product.is_active) fail("product-unavailable");

  if (isActive) {
    const { data: profile, error: profileError } = await supabase
      .from("business_network_profiles")
      .select("is_published,accepts_demand")
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (profileError || !profile?.is_published || !profile.accepts_demand) fail("publish-profile-first");

    let stock;
    try {
      stock = await loadStockQuantities({ supabase, organizationIds: [organizationId], productIds: [productId] });
    } catch {
      fail("stock-unavailable");
    }
    if (!stock.complete) fail("stock-unavailable");
    const onHand = stock.quantities.get(productId) ?? 0;
    if (available > onHand) fail("quantity-exceeds-stock");
  }

  const { error } = await supabase.from("business_supply_listings").upsert({
    organization_id: organizationId,
    product_id: productId,
    available_quantity: available,
    minimum_order_quantity: minimum,
    asking_price: askingPrice,
    currency: resolveCurrency(organization.default_currency),
    lead_time_days: leadTime,
    is_active: isActive,
    product_name: product.name,
    product_category: product.category ?? "",
    product_unit: product.unit,
    updated_at: new Date().toISOString(),
  }, { onConflict: "organization_id,product_id" });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("stock") || message.includes("inventory")) fail("quantity-exceeds-stock");
    if (error.code === "42501") fail("role");
    fail("listing-save");
  }
  complete("listing");
}

export async function postBuyerDemand(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const title = value(formData, "title");
  const category = value(formData, "category");
  const description = value(formData, "description");
  const quantity = numberValue(value(formData, "quantity"));
  const unit = value(formData, "unit");
  const maxPriceRaw = value(formData, "max_unit_price");
  const maxPrice = maxPriceRaw ? numberValue(maxPriceRaw) : null;
  const district = value(formData, "district");
  const city = value(formData, "city");
  const neededBy = value(formData, "needed_by");

  if (title.length < 3 || title.length > 160 || category.length > 100 ||
      description.length > 1200 || quantity === null || quantity <= 0 ||
      quantity > 1_000_000_000 || unit.length < 1 || unit.length > 24 ||
      (maxPriceRaw && (maxPrice === null || maxPrice < 0)) ||
      district.length < 2 || district.length > 100 ||
      city.length < 2 || city.length > 100 ||
      (neededBy && !/^\d{4}-\d{2}-\d{2}$/.test(neededBy))) {
    fail("invalid-demand");
  }

  const { supabase, organization } = await managerWorkspace(organizationId);
  const { error } = await supabase.from("demand_requests").insert({
    title,
    description,
    category,
    quantity,
    unit,
    max_unit_price: maxPrice,
    currency: resolveCurrency(organization.default_currency),
    country_code: (organization.country_code || "UG").toUpperCase(),
    district,
    city,
    needed_by: neededBy || null,
  });
  if (error) fail("demand-save");
  complete("demand");
}

export async function sendSupplierOffer(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const matchId = value(formData, "demand_match_id");
  const quantity = numberValue(value(formData, "offered_quantity"));
  const unitPrice = numberValue(value(formData, "unit_price"));
  const leadTime = Number(value(formData, "lead_time_days"));
  const notes = value(formData, "notes");

  if (!UUID.test(matchId) || quantity === null || quantity <= 0 ||
      unitPrice === null || unitPrice < 0 || !Number.isInteger(leadTime) ||
      leadTime < 0 || leadTime > 365 || notes.length > 1000) {
    fail("invalid-offer");
  }

  const { supabase } = await managerWorkspace(organizationId);
  const { data: match, error: matchError } = await supabase
    .from("demand_matches")
    .select("id,demand_id,listing_id,organization_id")
    .eq("id", matchId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (matchError || !match) fail("match-unavailable");

  const { data: listing, error: listingError } = await supabase
    .from("business_supply_listings")
    .select("available_quantity,minimum_order_quantity,currency,lead_time_days,is_active")
    .eq("id", match.listing_id)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (listingError || !listing || !listing.is_active) fail("listing-unavailable");

  const { data: demand, error: demandError } = await supabase
    .from("demand_requests")
    .select("status,unit")
    .eq("id", match.demand_id)
    .maybeSingle();
  if (demandError || !demand || demand.status !== "open") fail("demand-closed");
  if (quantity < Number(listing.minimum_order_quantity) ||
      quantity > Number(listing.available_quantity)) fail("invalid-offer-quantity");
  if (notes.length > 1000) fail("invalid-offer");

  const { error } = await supabase.from("supplier_offers").insert({
    demand_match_id: match.id,
    demand_id: match.demand_id,
    listing_id: match.listing_id,
    organization_id: organizationId,
    offered_quantity: quantity,
    unit_price: unitPrice,
    currency: listing.currency,
    lead_time_days: leadTime,
    notes,
    status: "sent",
  });
  if (error) {
    if (error.code === "23505") fail("offer-exists");
    if (error.message.toLowerCase().includes("quantity") || error.message.toLowerCase().includes("supply")) fail("invalid-offer-quantity");
    fail("offer-send");
  }
  complete("offer");
}

export async function selectTradeOffer(formData: FormData): Promise<void> {
  const offerId = value(formData, "offer_id");
  if (!UUID.test(offerId)) fail("invalid-offer");
  const { supabase } = await signedInClient();
  const { error } = await supabase.rpc("select_trade_offer", { p_offer_id: offerId });
  if (error) fail(error.message.toLowerCase().includes("already") ? "demand-already-selected" : "offer-select");
  complete("selected");
}

export async function respondTradeAgreement(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const agreementId = value(formData, "agreement_id");
  const accept = value(formData, "accept") === "true";
  if (!UUID.test(agreementId)) fail("invalid-agreement");
  const { supabase } = await managerWorkspace(organizationId);
  const { error } = await supabase.rpc("respond_trade_agreement", {
    p_agreement_id: agreementId,
    p_accept: accept,
    p_note: "",
  });
  if (error) fail("agreement-response");
  complete(accept ? "supplier-accepted" : "supplier-declined");
}

export async function confirmTradeAgreement(formData: FormData): Promise<void> {
  const agreementId = value(formData, "agreement_id");
  if (!UUID.test(agreementId)) fail("invalid-agreement");
  const { supabase } = await signedInClient();
  const { error } = await supabase.rpc("confirm_trade_agreement", { p_agreement_id: agreementId });
  if (error) fail("agreement-confirm");
  complete("buyer-confirmed");
}

export async function dispatchTradeAgreement(formData: FormData): Promise<void> {
  const organizationId = value(formData, "organization_id");
  const agreementId = value(formData, "agreement_id");
  if (!UUID.test(agreementId)) fail("invalid-agreement");
  const { supabase } = await managerWorkspace(organizationId);
  const { error } = await supabase.rpc("dispatch_trade_agreement", { p_agreement_id: agreementId });
  if (error) fail("agreement-dispatch");
  complete("dispatched");
}

export async function confirmTradeReceipt(formData: FormData): Promise<void> {
  const agreementId = value(formData, "agreement_id");
  if (!UUID.test(agreementId)) fail("invalid-agreement");
  const { supabase } = await signedInClient();
  const { error } = await supabase.rpc("confirm_trade_receipt", { p_agreement_id: agreementId });
  if (error) fail("receipt-confirm");
  complete("received");
}
