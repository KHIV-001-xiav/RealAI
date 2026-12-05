"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { hasMoreThanDecimalPlaces } from "@/lib/number-validation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function fail(code: string): never {
  redirect("/dashboard/network?error=" + encodeURIComponent(code));
}

async function requireUser() {
  if (!isSupabaseConfigured()) fail("not-configured");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) redirect("/login");
  return { supabase, userId };
}

async function requireWorkspaceManager(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  userId: string,
  allowStaff = false,
) {
  const { data, error } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) fail("workspace-access");
  const permittedRoles = allowStaff ? ["owner", "admin", "manager", "staff"] : ["owner", "admin", "manager"];
  if (!permittedRoles.includes(data.role)) fail("role");
}

export async function saveBusinessNetworkProfile(formData: FormData): Promise<void> {
  const { supabase, userId } = await requireUser();
  const organizationId = readText(formData, "organization_id");
  const publicName = readText(formData, "public_name");
  const about = readText(formData, "about");
  const countryCode = readText(formData, "country_code").toUpperCase();
  const district = readText(formData, "district");
  const city = readText(formData, "city");
  const operatingAreas = readText(formData, "operating_areas")
    .split(",")
    .map((area) => area.trim())
    .filter(Boolean)
    .slice(0, 10);
  const isPublished = readText(formData, "is_published") === "true";
  const acceptsDemand = readText(formData, "accepts_demand") === "true";

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId) ||
    publicName.length < 2 || publicName.length > 120 ||
    about.length > 700 ||
    !/^[A-Z]{2}$/.test(countryCode) ||
    district.length < 2 || district.length > 100 ||
    city.length < 2 || city.length > 100 ||
    operatingAreas.some((area) => area.length > 100)
  ) {
    fail("profile-details");
  }

  await requireWorkspaceManager(supabase, organizationId, userId);
  const { error } = await supabase.from("business_network_profiles").upsert(
    {
      organization_id: organizationId,
      public_name: publicName,
      about,
      country_code: countryCode,
      district,
      city,
      operating_areas: operatingAreas,
      is_published: isPublished,
      accepts_demand: acceptsDemand,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id" },
  );

  if (error) fail("profile-save");
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network?saved=profile");
}

export async function saveSupplyListing(formData: FormData): Promise<void> {
  const { supabase, userId } = await requireUser();
  const organizationId = readText(formData, "organization_id");
  const productId = readText(formData, "product_id");
  const availableQuantity = Number(readText(formData, "available_quantity"));
  const minimumOrderQuantity = Number(readText(formData, "minimum_order_quantity"));
  const askingPrice = Number(readText(formData, "asking_price"));
  const leadTimeDays = Number(readText(formData, "lead_time_days") || "0");
  const isActive = readText(formData, "is_active") === "true";

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId) ||
    !Number.isFinite(availableQuantity) || availableQuantity <= 0 || availableQuantity > 100000000 ||
    hasMoreThanDecimalPlaces(availableQuantity, 3) ||
    !Number.isFinite(minimumOrderQuantity) || minimumOrderQuantity <= 0 || minimumOrderQuantity > availableQuantity ||
    hasMoreThanDecimalPlaces(minimumOrderQuantity, 3) ||
    !Number.isFinite(askingPrice) || askingPrice < 0 || askingPrice > 999999999999.99 ||
    hasMoreThanDecimalPlaces(askingPrice, 2) ||
    !Number.isInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 365
  ) {
    fail("listing-details");
  }

  await requireWorkspaceManager(supabase, organizationId, userId);
  const [productResult, organizationResult] = await Promise.all([
    supabase.from("products")
      .select("id")
      .eq("id", productId)
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase.from("organizations")
      .select("default_currency")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);

  if (productResult.error || !productResult.data || organizationResult.error || !organizationResult.data) {
    fail("product-access");
  }

  const { error } = await supabase.from("business_supply_listings").upsert(
    {
      organization_id: organizationId,
      product_id: productId,
      available_quantity: availableQuantity,
      minimum_order_quantity: minimumOrderQuantity,
      asking_price: askingPrice,
      currency: organizationResult.data.default_currency || "UGX",
      lead_time_days: leadTimeDays,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,product_id" },
  );

  if (error) {
    if (error.code === "23514" && error.message.toLowerCase().includes("recorded inventory")) {
      fail("listing-stock");
    }
    fail("listing-save");
  }
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network?saved=listing");
}

export async function createDemandRequest(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const title = readText(formData, "title");
  const description = readText(formData, "description");
  const category = readText(formData, "category");
  const quantity = Number(readText(formData, "quantity"));
  const unit = readText(formData, "unit");
  const maxPriceRaw = readText(formData, "max_unit_price");
  const maxUnitPrice = maxPriceRaw ? Number(maxPriceRaw) : null;
  const currency = readText(formData, "currency").toUpperCase();
  const countryCode = readText(formData, "country_code").toUpperCase();
  const district = readText(formData, "district");
  const city = readText(formData, "city");
  const neededByRaw = readText(formData, "needed_by");
  const neededBy = neededByRaw || null;

  if (
    title.length < 3 || title.length > 160 ||
    description.length > 1200 ||
    category.length > 100 ||
    !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000000 ||
    hasMoreThanDecimalPlaces(quantity, 3) ||
    unit.length < 1 || unit.length > 24 ||
    (maxUnitPrice !== null && (
      !Number.isFinite(maxUnitPrice) || maxUnitPrice < 0 || maxUnitPrice > 999999999999.99 ||
      hasMoreThanDecimalPlaces(maxUnitPrice, 2)
    )) ||
    !/^[A-Z]{3}$/.test(currency) ||
    !/^[A-Z]{2}$/.test(countryCode) ||
    district.length < 2 || district.length > 100 ||
    city.length < 2 || city.length > 100 ||
    (neededBy !== null && !/^\d{4}-\d{2}-\d{2}$/.test(neededBy))
  ) {
    fail("demand-details");
  }

  const { data, error } = await supabase.from("demand_requests").insert({
    title,
    description,
    category,
    quantity,
    unit,
    max_unit_price: maxUnitPrice,
    currency,
    country_code: countryCode,
    district,
    city,
    needed_by: neededBy,
  }).select("id").single();

  if (error || !data) fail("demand-save");
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network?demand=" + encodeURIComponent(data.id));
}

export async function submitSupplierOffer(formData: FormData): Promise<void> {
  const { supabase, userId } = await requireUser();
  const organizationId = readText(formData, "organization_id");
  const matchId = readText(formData, "demand_match_id");
  const offeredQuantity = Number(readText(formData, "offered_quantity"));
  const unitPrice = Number(readText(formData, "unit_price"));
  const leadTimeDays = Number(readText(formData, "lead_time_days") || "0");
  const notes = readText(formData, "notes");

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId) ||
    !Number.isFinite(offeredQuantity) || offeredQuantity <= 0 || offeredQuantity > 100000000 ||
    hasMoreThanDecimalPlaces(offeredQuantity, 3) ||
    !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 999999999999.99 ||
    hasMoreThanDecimalPlaces(unitPrice, 2) ||
    !Number.isInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 365 ||
    notes.length > 1000
  ) {
    fail("offer-details");
  }

  await requireWorkspaceManager(supabase, organizationId, userId, true);

  const { data: match, error: matchError } = await supabase
    .from("demand_matches")
    .select("id,demand_id,listing_id,organization_id")
    .eq("id", matchId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (matchError || !match) fail("match-access");

  const { data: listing, error: listingError } = await supabase
    .from("business_supply_listings")
    .select("available_quantity,minimum_order_quantity,currency")
    .eq("id", match.listing_id)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (listingError || !listing || offeredQuantity > Number(listing.available_quantity)) {
    fail("offer-quantity");
  }
  if (offeredQuantity < Number(listing.minimum_order_quantity)) {
    fail("offer-minimum");
  }

  const { error } = await supabase.from("supplier_offers").insert({
    demand_match_id: match.id,
    demand_id: match.demand_id,
    listing_id: match.listing_id,
    organization_id: organizationId,
    offered_quantity: offeredQuantity,
    unit_price: unitPrice,
    currency: listing.currency,
    lead_time_days: leadTimeDays,
    notes,
  });

  if (error) fail(error.code === "23505" ? "offer-exists" : "offer-save");
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network?saved=offer");
}


export async function markNetworkNotificationRead(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const notificationId = readText(formData, "notification_id");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(notificationId)) {
    fail("notification-id");
  }

  const { error } = await supabase
    .from("network_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId);

  if (error) fail("notification-read");
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network#notifications");
}


const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function tradeFailureCode(message: string): string {
  const value = message.toLowerCase();
  if (value.includes("trade-stock") || value.includes("reserved-stock") || value.includes("reservation-no-longer")) return "trade-stock";
  if (value.includes("trade-demand-already-selected")) return "trade-already-selected";
  if (value.includes("trade-not-awaiting-supplier") || value.includes("trade-not-awaiting-buyer")) return "trade-state";
  if (value.includes("trade-supplier-manager-required")) return "trade-role";
  if (value.includes("trade-supplier-unavailable") || value.includes("trade-supply-no-longer-active") || value.includes("trade-supplier-paused")) return "trade-unavailable";
  if (value.includes("trade-offer-unavailable")) return "trade-offer-unavailable";
  if (value.includes("trade-cannot-cancel-current-state")) return "trade-cancel-state";
  if (value.includes("trade-buyer-only")) return "trade-buyer-only";
  return "trade-action";
}

async function runTradeAction(
  rpcName: string,
  args: Record<string, string | boolean>,
  success: string,
): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc(rpcName, args);
  if (error) fail(tradeFailureCode(error.message));
  revalidatePath("/dashboard/network");
  redirect("/dashboard/network?saved=" + encodeURIComponent(success));
}

function readAgreementId(formData: FormData): string {
  const agreementId = readText(formData, "agreement_id");
  if (!UUID_PATTERN.test(agreementId)) fail("trade-id");
  return agreementId;
}

export async function selectTradeOffer(formData: FormData): Promise<void> {
  const offerId = readText(formData, "offer_id");
  if (!UUID_PATTERN.test(offerId)) fail("trade-id");
  await runTradeAction("select_trade_offer", { p_offer_id: offerId }, "trade-selected");
}

export async function respondToTradeAgreement(formData: FormData): Promise<void> {
  const agreementId = readAgreementId(formData);
  const accept = readText(formData, "accept") === "true";
  const note = readText(formData, "note");
  if (note.length > 500) fail("trade-note");
  await runTradeAction(
    "respond_trade_agreement",
    { p_agreement_id: agreementId, p_accept: accept, p_note: note },
    accept ? "trade-accepted" : "trade-declined",
  );
}

export async function confirmTradeAgreement(formData: FormData): Promise<void> {
  await runTradeAction(
    "confirm_trade_agreement",
    { p_agreement_id: readAgreementId(formData) },
    "trade-confirmed",
  );
}

export async function dispatchTradeAgreement(formData: FormData): Promise<void> {
  await runTradeAction(
    "dispatch_trade_agreement",
    { p_agreement_id: readAgreementId(formData) },
    "trade-dispatched",
  );
}

export async function confirmTradeReceipt(formData: FormData): Promise<void> {
  await runTradeAction(
    "confirm_trade_receipt",
    { p_agreement_id: readAgreementId(formData) },
    "trade-completed",
  );
}

export async function cancelTradeAgreement(formData: FormData): Promise<void> {
  const agreementId = readAgreementId(formData);
  const note = readText(formData, "note");
  if (note.length > 500) fail("trade-note");
  await runTradeAction(
    "cancel_trade_agreement",
    { p_agreement_id: agreementId, p_note: note },
    "trade-cancelled",
  );
}
