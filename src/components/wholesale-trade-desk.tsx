'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Workspace = {
  id: string;
  name: string;
  country_code: string;
  default_currency: string;
  role: string;
};

type Profile = {
  organization_id: string;
  public_name: string;
  about: string;
  country_code: string;
  district: string;
  city: string;
  operating_areas: string[];
  is_published: boolean;
  accepts_demand: boolean;
  verification_status: string;
};

type Product = {
  id: string;
  name: string;
  sku: string;
  category: string | null;
  unit: string;
  selling_price: number | string;
};

type Listing = {
  id: string;
  organization_id: string;
  product_id: string;
  available_quantity: number | string;
  minimum_order_quantity: number | string;
  asking_price: number | string;
  currency: string;
  lead_time_days: number;
  is_active: boolean;
  product_name: string;
  product_category: string;
  product_unit: string;
  updated_at: string;
};

type Demand = {
  id: string;
  title: string;
  description: string;
  category: string;
  quantity: number | string;
  unit: string;
  max_unit_price: number | string | null;
  currency: string;
  country_code: string;
  district: string;
  city: string;
  needed_by: string | null;
  status: string;
  created_at: string;
};

type Match = {
  id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  match_score: number;
  match_reasons: string[];
};

type Offer = {
  id: string;
  demand_match_id: string;
  demand_id: string;
  listing_id: string;
  organization_id: string;
  offered_quantity: number | string;
  unit_price: number | string;
  currency: string;
  lead_time_days: number;
  notes: string;
  status: string;
  created_at: string;
};

type Agreement = {
  id: string;
  agreement_number: string;
  demand_id: string;
  offer_id: string;
  buyer_user_id: string;
  supplier_organization_id: string;
  product_name_snapshot: string;
  quantity: number | string;
  unit: string;
  unit_price: number | string;
  currency: string;
  lead_time_days: number;
  status: string;
  buyer_note: string;
  supplier_note: string;
  order_number: string | null;
  created_at: string;
};

type Notification = {
  id: string;
  event_type: string;
  title: string;
  message: string;
  read_at: string | null;
  created_at: string;
};

type MatchView = { match: Match; demand: Demand; listing: Listing; offer: Offer | null };
type BuyerOfferView = { offer: Offer; listing: Listing; seller: Profile | null };

type Snapshot = {
  profile: Profile | null;
  products: Product[];
  stock: Record<string, number>;
  ownListings: Listing[];
  buyerOffers: BuyerOfferView[];
  supplierMatches: MatchView[];
  buyerAgreements: Agreement[];
  supplierAgreements: Agreement[];
  notifications: Notification[];
};

type Props = {
  workspaces: Workspace[];
  userId: string;
};

const canManage = (role: string) => ["owner", "admin", "manager"].includes(role);
const numberInput = (value: string) => /^\d+(\.\d{1,3})?$/.test(value.trim()) && Number.isFinite(Number(value));

function money(value: number | string, currency: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Price unavailable";
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: (currency || "UGX").toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return (currency || "UGX").toUpperCase() + " " + amount.toLocaleString("en-UG");
  }
}

function actionError(error: { code?: string; message?: string } | null) {
  const message = (error?.message ?? "").toLowerCase();
  if (error?.code === "23505") return "This record already exists. Refresh and check the current request.";
  if (error?.code === "42501" || message.includes("permission")) return "Your workspace role does not allow this action.";
  if (message.includes("stock") || message.includes("supply")) return "The supplier's available stock has changed. Refresh the listing before trying again.";
  if (message.includes("unit")) return "The requested unit does not match the supplier's product unit.";
  if (message.includes("verification")) return "The supplier must complete XiAV business verification before trading.";
  if (message.includes("awaiting") || message.includes("trade-")) return "The trade status changed. Refresh and review the latest agreement.";
  return "XiAV could not complete the action. Refresh and try again.";
}

function statusText(status: string) {
  const labels: Record<string, string> = {
    awaiting_supplier: "Waiting for supplier",
    awaiting_buyer: "Waiting for buyer",
    confirmed: "Confirmed · awaiting fulfilment",
    dispatched: "Dispatched · awaiting receipt",
    completed: "Completed",
    supplier_declined: "Supplier declined",
    buyer_cancelled: "Buyer cancelled",
    supplier_cancelled: "Supplier cancelled",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

export function WholesaleTradeDesk({ workspaces, userId }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "");
  const workspace = workspaces.find((item) => item.id === workspaceId) ?? workspaces[0];
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [profileName, setProfileName] = useState("");
  const [profileAbout, setProfileAbout] = useState("");
  const [profileDistrict, setProfileDistrict] = useState("");
  const [profileCity, setProfileCity] = useState("");
  const [profilePublished, setProfilePublished] = useState(false);
  const [acceptsDemand, setAcceptsDemand] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [availableQuantity, setAvailableQuantity] = useState("");
  const [minimumQuantity, setMinimumQuantity] = useState("1");
  const [askingPrice, setAskingPrice] = useState("");
  const [leadTime, setLeadTime] = useState("0");

  const [demandTitle, setDemandTitle] = useState("");
  const [demandCategory, setDemandCategory] = useState("");
  const [demandDescription, setDemandDescription] = useState("");
  const [demandQuantity, setDemandQuantity] = useState("");
  const [demandUnit, setDemandUnit] = useState("kg");
  const [demandMaxPrice, setDemandMaxPrice] = useState("");
  const [demandDistrict, setDemandDistrict] = useState("");
  const [demandCity, setDemandCity] = useState("");
  const [neededBy, setNeededBy] = useState("");

  const [offerDraft, setOfferDraft] = useState<MatchView | null>(null);
  const [offerQuantity, setOfferQuantity] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerLeadTime, setOfferLeadTime] = useState("0");
  const [offerNote, setOfferNote] = useState("");

  const load = useCallback(async () => {
    if (!workspace) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [profileResult, listingResult, productResult, stockResult, demandResult,
        buyerAgreementResult, supplierAgreementResult, supplierMatchResult, notificationResult] = await Promise.all([
        supabase.from("business_network_profiles")
          .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand,verification_status")
          .eq("organization_id", workspace.id).maybeSingle(),
        supabase.from("business_supply_listings")
          .select("id,organization_id,product_id,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active,product_name,product_category,product_unit,updated_at")
          .eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("products")
          .select("id,name,sku,category,unit,selling_price")
          .eq("organization_id", workspace.id).eq("is_active", true).order("name", { ascending: true }).limit(500),
        supabase.from("stock_movements")
          .select("product_id,quantity_delta")
          .eq("organization_id", workspace.id).limit(10000),
        supabase.rpc("list_my_demand_requests"),
        supabase.from("trade_agreements")
          .select("id,agreement_number,demand_id,offer_id,buyer_user_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,order_number,created_at")
          .eq("buyer_user_id", userId).order("created_at", { ascending: false }).limit(100),
        supabase.from("trade_agreements")
          .select("id,agreement_number,demand_id,offer_id,buyer_user_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,order_number,created_at")
          .eq("supplier_organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("demand_matches")
          .select("id,demand_id,listing_id,organization_id,match_score,match_reasons")
          .eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("network_notifications")
          .select("id,event_type,title,message,read_at,created_at")
          .eq("recipient_user_id", userId).order("created_at", { ascending: false }).limit(12),
      ]);

      const results = [profileResult, listingResult, productResult, stockResult, demandResult,
        buyerAgreementResult, supplierAgreementResult, supplierMatchResult, notificationResult];
      const failed = results.find((item) => item.error);
      if (failed?.error) throw failed.error;

      const profile = (profileResult.data ?? null) as Profile | null;
      const ownListings = (listingResult.data ?? []) as Listing[];
      const products = (productResult.data ?? []) as Product[];
      const stock: Record<string, number> = {};
      for (const movement of stockResult.data ?? []) {
        const key = String(movement.product_id);
        stock[key] = (stock[key] ?? 0) + Number(movement.quantity_delta ?? 0);
      }
      const demands = (demandResult.data ?? []) as Demand[];
      const supplierMatches = (supplierMatchResult.data ?? []) as Match[];
      const supplierDemandIds = [...new Set(supplierMatches.map((item) => item.demand_id))];
      const buyerDemandIds = demands.map((item) => item.id);
      const allDemandIds = [...new Set([...buyerDemandIds, ...supplierDemandIds])];
      const buyerMatchesResult = buyerDemandIds.length
        ? await supabase.from("demand_matches")
            .select("id,demand_id,listing_id,organization_id,match_score,match_reasons")
            .in("demand_id", buyerDemandIds).limit(300)
        : { data: [], error: null };
      const supplierDemandResult = supplierDemandIds.length
        ? await supabase.from("demand_requests")
            .select("id,title,description,category,quantity,unit,max_unit_price,currency,country_code,district,city,needed_by,status,created_at")
            .in("id", supplierDemandIds)
        : { data: [], error: null };
      const buyerOfferResult = buyerDemandIds.length
        ? await supabase.from("supplier_offers")
            .select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at")
            .in("demand_id", buyerDemandIds).order("created_at", { ascending: false }).limit(300)
        : { data: [], error: null };
      const ownOfferResult = await supabase.from("supplier_offers")
        .select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at")
        .eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100);
      if (buyerMatchesResult.error || supplierDemandResult.error || buyerOfferResult.error || ownOfferResult.error) {
        throw buyerMatchesResult.error ?? supplierDemandResult.error ?? buyerOfferResult.error ?? ownOfferResult.error;
      }

      const buyerMatches = (buyerMatchesResult.data ?? []) as Match[];
      const demandRows = (supplierDemandResult.data ?? []) as Demand[];
      const supplierOffers = (ownOfferResult.data ?? []) as Offer[];
      const buyerOffers = (buyerOfferResult.data ?? []) as Offer[];
      const allOffers = [...new Map([...buyerOffers, ...supplierOffers].map((item) => [item.id, item])).values()];
      const listingIds = [...new Set([...ownListings.map((item) => item.id), ...buyerMatches.map((item) => item.listing_id), ...supplierMatches.map((item) => item.listing_id)])];
      const listingResultAll = listingIds.length
        ? await supabase.from("business_supply_listings")
            .select("id,organization_id,product_id,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active,product_name,product_category,product_unit,updated_at")
            .in("id", listingIds)
        : { data: [], error: null };
      if (listingResultAll.error) throw listingResultAll.error;
      const allListings = [...new Map([...ownListings, ...((listingResultAll.data ?? []) as Listing[])].map((item) => [item.id, item])).values()];
      const listingMap = new Map(allListings.map((item) => [item.id, item]));
      const profileIds = [...new Set(allListings.map((item) => item.organization_id))];
      const profileResultAll = profileIds.length
        ? await supabase.from("business_network_profiles")
            .select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand,verification_status")
            .in("organization_id", profileIds)
        : { data: [], error: null };
      if (profileResultAll.error) throw profileResultAll.error;
      const profileMap = new Map(((profileResultAll.data ?? []) as Profile[]).map((item) => [item.organization_id, item]));
      const offerMap = new Map(allOffers.map((item) => [item.demand_match_id, item]));
      const demandMap = new Map(demandRows.map((item) => [item.id, item]));
      const supplierMatchViews = supplierMatches.flatMap((match) => {
        const demand = demandMap.get(match.demand_id);
        const listing = listingMap.get(match.listing_id);
        if (!demand || !listing) return [];
        return [{ match, demand, listing, offer: offerMap.get(match.id) ?? null }];
      });
      const buyerOfferViews = buyerOffers.flatMap((offer) => {
        const listing = listingMap.get(offer.listing_id);
        if (!listing) return [];
        return [{ offer, listing, seller: profileMap.get(offer.organization_id) ?? null }];
      });

      setProfileName(profile?.public_name ?? workspace.name);
      setProfileAbout(profile?.about ?? "");
      setProfileDistrict(profile?.district ?? "");
      setProfileCity(profile?.city ?? "");
      setProfilePublished(Boolean(profile?.is_published));
      setAcceptsDemand(profile?.accepts_demand ?? true);
      setSnapshot({
        profile, products, stock, ownListings, buyerOffers: buyerOfferViews,
        supplierMatches: supplierMatchViews,
        buyerAgreements: (buyerAgreementResult.data ?? []) as Agreement[],
        supplierAgreements: (supplierAgreementResult.data ?? []) as Agreement[],
        notifications: (notificationResult.data ?? []) as Notification[],
      });
      if (buyerDemandIds.length && !allDemandIds.length) {
        setNotice("Your buyer requests are saved. Supplier matches will appear as verified businesses publish eligible stock.");
      }
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setLoading(false);
    }
  }, [supabase, workspace, userId]);

  useEffect(() => { void load(); }, [load]);

  const selectedProduct = snapshot?.products.find((item) => item.id === selectedProductId) ?? null;
  const isManager = workspace ? canManage(workspace.role) : false;
  const verified = snapshot?.profile?.verification_status === "verified";

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !isManager) return setError("Only an owner, admin or manager can manage supplier visibility.");
    const name = profileName.trim();
    const district = profileDistrict.trim();
    const city = profileCity.trim();
    if (name.length < 2 || name.length > 120 || district.length < 2 || city.length < 2 || profileAbout.trim().length > 700) {
      return setError("Enter the business name, district and town. The description can be up to 700 characters.");
    }
    if (profilePublished && !verified) {
      return setError("Complete XiAV seller verification before publishing your supplier profile.");
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { error: writeError } = await supabase.from("business_network_profiles").upsert({
        organization_id: workspace.id,
        public_name: name,
        about: profileAbout.trim(),
        country_code: workspace.country_code || "UG",
        district,
        city,
        operating_areas: [district, city],
        is_published: profilePublished,
        accepts_demand: acceptsDemand,
        updated_at: new Date().toISOString(),
      }, { onConflict: "organization_id" });
      if (writeError) throw writeError;
      setNotice(profilePublished ? "Verified supplier profile published." : "Supplier profile saved.");
      await load();
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setSaving(false);
    }
  };

  const createListing = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !isManager || !verified) return setError("Only a verified seller's owner, admin or manager can publish wholesale supply.");
    const available = Number(availableQuantity);
    const minimum = Number(minimumQuantity);
    const price = Number(askingPrice);
    const days = Number(leadTime);
    const recordedStock = snapshot?.stock[selectedProductId] ?? 0;
    if (!snapshot?.profile?.is_published || !snapshot.profile.accepts_demand) return setError("Publish the verified supplier profile and enable buyer requests first.");
    if (!selectedProduct || !numberInput(availableQuantity) || !numberInput(minimumQuantity) || !numberInput(askingPrice) ||
      available <= 0 || minimum <= 0 || minimum > available || price < 0 || available > recordedStock ||
      !Number.isInteger(days) || days < 0 || days > 365) {
      return setError("Check the product, price, quantity and lead time. Listed quantity cannot exceed recorded stock.");
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { error: writeError } = await supabase.from("business_supply_listings").insert({
        organization_id: workspace.id,
        product_id: selectedProduct.id,
        available_quantity: available,
        minimum_order_quantity: minimum,
        asking_price: price,
        currency: (workspace.default_currency || "UGX").toUpperCase(),
        lead_time_days: days,
        is_active: true,
        product_name: selectedProduct.name,
        product_category: selectedProduct.category ?? "",
        product_unit: selectedProduct.unit,
      });
      if (writeError) throw writeError;
      setSelectedProductId("");
      setAvailableQuantity("");
      setMinimumQuantity("1");
      setAskingPrice("");
      setLeadTime("0");
      setNotice("Wholesale supply published from your catalogue and recorded stock.");
      await load();
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setSaving(false);
    }
  };

  const createDemand = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace) return;
    const quantity = Number(demandQuantity);
    const maxPrice = demandMaxPrice.trim() ? Number(demandMaxPrice) : null;
    if (demandTitle.trim().length < 3 || demandTitle.trim().length > 160 ||
      demandDistrict.trim().length < 2 || demandCity.trim().length < 2 ||
      !numberInput(demandQuantity) || quantity <= 0 ||
      demandUnit.trim().length < 1 || demandUnit.trim().length > 24 ||
      (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) ||
      demandDescription.trim().length > 1200 || demandCategory.trim().length > 100) {
      return setError("Enter the product, quantity, unit, district and town. Check the optional budget and description.");
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { error: writeError } = await supabase.from("demand_requests").insert({
        title: demandTitle.trim(),
        description: demandDescription.trim(),
        category: demandCategory.trim(),
        quantity,
        unit: demandUnit.trim(),
        max_unit_price: maxPrice,
        currency: (workspace.default_currency || "UGX").toUpperCase(),
        country_code: (workspace.country_code || "UG").toUpperCase(),
        district: demandDistrict.trim(),
        city: demandCity.trim(),
        needed_by: neededBy || null,
      });
      if (writeError) throw writeError;
      setDemandTitle("");
      setDemandCategory("");
      setDemandDescription("");
      setDemandQuantity("");
      setDemandMaxPrice("");
      setNeededBy("");
      setNotice("Your wholesale request has been posted. XiAV will match it against verified suppliers' current listings.");
      await load();
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setSaving(false);
    }
  };

  const startOffer = (view: MatchView) => {
    const quantity = Math.min(Number(view.demand.quantity), Number(view.listing.available_quantity));
    setOfferDraft(view);
    setOfferQuantity(String(quantity));
    setOfferPrice(String(view.listing.asking_price));
    setOfferLeadTime(String(view.listing.lead_time_days));
    setOfferNote("");
  };

  const sendOffer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !offerDraft || !isManager || !verified) return;
    const quantity = Number(offerQuantity);
    const price = Number(offerPrice);
    const days = Number(offerLeadTime);
    if (!numberInput(offerQuantity) || quantity <= 0 || quantity > Number(offerDraft.listing.available_quantity) ||
      quantity < Number(offerDraft.listing.minimum_order_quantity) || !Number.isFinite(price) || price < 0 ||
      !Number.isInteger(days) || days < 0 || days > 365 || offerNote.trim().length > 1000) {
      return setError("Check the offered quantity, price and delivery lead time against the buyer's request and listing.");
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data: currentListing, error: listingError } = await supabase.from("business_supply_listings")
        .select("available_quantity,minimum_order_quantity,is_active,product_id")
        .eq("id", offerDraft.listing.id).eq("organization_id", workspace.id).maybeSingle();
      if (listingError || !currentListing || !currentListing.is_active) throw listingError ?? new Error("Supply listing is no longer active.");
      const { data: movements, error: stockError } = await supabase.from("stock_movements")
        .select("quantity_delta").eq("organization_id", workspace.id).eq("product_id", currentListing.product_id).limit(10000);
      if (stockError) throw stockError;
      const stockOnHand = (movements ?? []).reduce((sum, item) => sum + Number(item.quantity_delta ?? 0), 0);
      if (quantity > Math.min(Number(currentListing.available_quantity), stockOnHand) ||
        quantity < Number(currentListing.minimum_order_quantity)) {
        throw new Error("Stock is no longer sufficient for this quotation.");
      }
      const { error: offerError } = await supabase.from("supplier_offers").insert({
        demand_match_id: offerDraft.match.id,
        demand_id: offerDraft.match.demand_id,
        listing_id: offerDraft.match.listing_id,
        organization_id: workspace.id,
        offered_quantity: quantity,
        unit_price: price,
        currency: offerDraft.listing.currency,
        lead_time_days: days,
        notes: offerNote.trim(),
        status: "sent",
      });
      if (offerError) throw offerError;
      setOfferDraft(null);
      setNotice("Quotation sent to the buyer. It is not an accepted order or stock reservation.");
      await load();
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setSaving(false);
    }
  };

  const runTradeAction = async (id: string, action: "select" | "decline" | "accept" | "confirm" | "dispatch" | "received" | "cancel") => {
    setWorkingId(id);
    setError("");
    setNotice("");
    try {
      let result: { error: { code?: string; message?: string } | null };
      if (action === "select") result = await supabase.rpc("select_trade_offer", { p_offer_id: id });
      else if (action === "decline" || action === "accept") {
        result = await supabase.rpc("respond_trade_agreement", { p_agreement_id: id, p_accept: action === "accept", p_note: "" });
      } else if (action === "confirm") result = await supabase.rpc("confirm_trade_agreement", { p_agreement_id: id });
      else if (action === "dispatch") result = await supabase.rpc("dispatch_trade_agreement", { p_agreement_id: id });
      else if (action === "received") result = await supabase.rpc("confirm_trade_receipt", { p_agreement_id: id });
      else result = await supabase.rpc("cancel_trade_agreement", { p_agreement_id: id, p_note: "Cancelled by an authorised trade participant." });
      if (result.error) throw result.error;
      const messages: Record<string, string> = {
        select: "Offer selected. The supplier must confirm availability.",
        decline: "Supplier declined the trade agreement.",
        accept: "Supplier accepted. The buyer can now review and confirm.",
        confirm: "Trade confirmed. XiAV created the supplier's unpaid order; no payment was collected.",
        dispatch: "Supplier marked the goods as dispatched.",
        received: "Buyer confirmed receipt. Supplier stock and order records were updated.",
        cancel: "Trade agreement cancelled.",
      };
      setNotice(messages[action]);
      await load();
    } catch (caught) {
      setError(actionError(caught as { code?: string; message?: string }));
    } finally {
      setWorkingId(null);
    }
  };

  const startPayment = async (agreement: Agreement) => {
    setWorkingId(agreement.id);
    setError("");
    setNotice("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (sessionError || !accessToken) throw new Error("Your XiAV session has expired. Sign in again.");
      const response = await fetch("/api/payments/trade-agreement", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ agreementId: agreement.id }),
      });
      const payload = await response.json() as { ok?: boolean; message?: string; url?: string };
      if (!response.ok || payload.ok !== true || typeof payload.url !== "string") {
        throw new Error(payload.message || "XiAV could not prepare the supplier's secure checkout.");
      }
      const checkout = new URL(payload.url);
      if (checkout.protocol !== "https:" || !["xiav.business", "www.xiav.business"].includes(checkout.hostname)) {
        throw new Error("XiAV returned an unexpected checkout address. No payment was started.");
      }
      window.location.assign(checkout.toString());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Secure supplier checkout could not be opened.");
      setWorkingId(null);
    }
  };

  const allAgreements = useMemo(() => {
    const byId = new Map<string, Agreement>();
    for (const item of snapshot?.buyerAgreements ?? []) byId.set(item.id, item);
    for (const item of snapshot?.supplierAgreements ?? []) byId.set(item.id, item);
    return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [snapshot]);

  if (!workspaces.length) {
    return (
      <section className="module-panel">
        <h2>Create a business workspace first</h2>
        <p className="muted">Wholesale trading connects demand, supplier offers and orders to real XiAV business records.</p>
        <a className="button button-primary" href="/dashboard">Open your business workspace</a>
      </section>
    );
  }

  return (
    <div className="wholesale-desk">
      {workspaces.length > 1 ? (
        <label className="field wholesale-workspace-picker">
          Active business
          <select value={workspace?.id ?? ""} onChange={(event) => setWorkspaceId(event.target.value)}>
            {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}
          </select>
        </label>
      ) : null}

      {notice ? <div className="inline-notice success-notice" role="status">{notice}</div> : null}
      {error ? <div className="inline-notice error-notice" role="alert">{error}</div> : null}

      <section className="module-panel wholesale-panel">
        <div className="wholesale-section-heading">
          <div>
            <p className="eyebrow">YOUR SUPPLIER PROFILE</p>
            <h2>Be discoverable by buyers</h2>
            <p className="muted">Verification comes first. Only verified, published suppliers and active stock-backed listings can appear in public wholesale discovery.</p>
          </div>
          <span className={"marketplace-status " + (verified ? "marketplace-status-verified" : "marketplace-status-pending")}>
            {snapshot?.profile?.verification_status ?? "unverified"}
          </span>
        </div>
        {snapshot?.profile?.verification_status !== "verified" ? (
          <p className="wholesale-info">Complete <a href="/dashboard/marketplace">business verification</a> before publishing supplier stock or sending quotations.</p>
        ) : null}
        <form className="wholesale-form" onSubmit={saveProfile}>
          <label className="field">Public business name
            <input value={profileName} onChange={(event) => setProfileName(event.target.value)} minLength={2} maxLength={120} required />
          </label>
          <label className="field">What do you supply?
            <textarea value={profileAbout} onChange={(event) => setProfileAbout(event.target.value)} rows={3} maxLength={700} />
          </label>
          <div className="wholesale-form-grid">
            <label className="field">District
              <input value={profileDistrict} onChange={(event) => setProfileDistrict(event.target.value)} minLength={2} maxLength={120} required />
            </label>
            <label className="field">Town / city
              <input value={profileCity} onChange={(event) => setProfileCity(event.target.value)} minLength={2} maxLength={120} required />
            </label>
          </div>
          <label className="wholesale-check">
            <input type="checkbox" checked={profilePublished} onChange={(event) => setProfilePublished(event.target.checked)} disabled={!verified || !isManager} />
            <span>Publish my verified supplier profile</span>
          </label>
          <label className="wholesale-check">
            <input type="checkbox" checked={acceptsDemand} onChange={(event) => setAcceptsDemand(event.target.checked)} disabled={!isManager} />
            <span>Accept relevant buyer requests</span>
          </label>
          <button className="button button-primary" type="submit" disabled={saving || !isManager}>{saving ? "Saving…" : "Save supplier profile"}</button>
          {!isManager ? <p className="field-help">Only an owner, admin or manager can change supplier settings.</p> : null}
        </form>
      </section>

      <div className="wholesale-two-column">
        <section className="module-panel wholesale-panel">
          <div className="wholesale-section-heading">
            <div>
              <p className="eyebrow">FOR WHOLESALERS & DISTRIBUTORS</p>
              <h2>Publish available supply</h2>
              <p className="muted">List only products already in your XiAV catalogue. Quantity cannot exceed recorded stock.</p>
            </div>
          </div>
          <form className="wholesale-form" onSubmit={createListing}>
            <label className="field">Product
              <select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)} required>
                <option value="">Choose a catalogue product</option>
                {(snapshot?.products ?? []).map((product) => (
                  <option key={product.id} value={product.id}>{product.name} · {snapshot?.stock[product.id] ?? 0} {product.unit} recorded</option>
                ))}
              </select>
            </label>
            {selectedProduct ? <p className="wholesale-helper">Recorded stock: {(snapshot?.stock[selectedProduct.id] ?? 0).toLocaleString("en-UG")} {selectedProduct.unit}. Use only physically available goods.</p> : null}
            <div className="wholesale-form-grid wholesale-form-grid-three">
              <label className="field">Available quantity
                <input type="number" inputMode="decimal" min="0.001" step="0.001" value={availableQuantity} onChange={(event) => setAvailableQuantity(event.target.value)} required />
              </label>
              <label className="field">Minimum order
                <input type="number" inputMode="decimal" min="0.001" step="0.001" value={minimumQuantity} onChange={(event) => setMinimumQuantity(event.target.value)} required />
              </label>
              <label className="field">Price / unit
                <input type="number" inputMode="decimal" min="0" step="0.01" value={askingPrice} onChange={(event) => setAskingPrice(event.target.value)} required />
              </label>
            </div>
            <label className="field">Preparation / delivery lead time (days)
              <input type="number" min="0" max="365" step="1" value={leadTime} onChange={(event) => setLeadTime(event.target.value)} required />
            </label>
            <button className="button button-primary" type="submit" disabled={saving || !isManager || !verified || !snapshot?.profile?.is_published}>
              {saving ? "Publishing…" : "Publish wholesale supply"}
            </button>
            {(!verified || !snapshot?.profile?.is_published) ? <p className="field-help">Verify and publish the supplier profile to activate listings.</p> : null}
          </form>
          <div className="wholesale-list">
            {(snapshot?.ownListings ?? []).map((listing) => (
              <article className="wholesale-list-row" key={listing.id}>
                <div><strong>{listing.product_name}</strong><span>{Number(listing.available_quantity).toLocaleString("en-UG")} {listing.product_unit} · MOQ {Number(listing.minimum_order_quantity).toLocaleString("en-UG")}</span></div>
                <div className="wholesale-list-price">{money(listing.asking_price, listing.currency)}<small>{listing.is_active ? "Active" : "Paused"}</small></div>
              </article>
            ))}
            {!loading && !snapshot?.ownListings.length ? <p className="wholesale-helper">No wholesale listings yet.</p> : null}
          </div>
        </section>

        <section className="module-panel wholesale-panel">
          <div className="wholesale-section-heading">
            <div>
              <p className="eyebrow">FOR RETAILERS & BUYERS</p>
              <h2>Request bulk supply</h2>
              <p className="muted">Tell verified suppliers what you need. Your contact details are not shown to suppliers at this stage.</p>
            </div>
          </div>
          <form className="wholesale-form" onSubmit={createDemand}>
            <label className="field">Product or material needed
              <input value={demandTitle} onChange={(event) => setDemandTitle(event.target.value)} minLength={3} maxLength={160} placeholder="e.g. Maize flour, cooking oil, cement" required />
            </label>
            <div className="wholesale-form-grid wholesale-form-grid-three">
              <label className="field">Quantity
                <input type="number" inputMode="decimal" min="0.001" step="0.001" value={demandQuantity} onChange={(event) => setDemandQuantity(event.target.value)} required />
              </label>
              <label className="field">Unit
                <input value={demandUnit} onChange={(event) => setDemandUnit(event.target.value)} maxLength={24} placeholder="kg, bags, cartons" required />
              </label>
              <label className="field">Maximum price / unit (optional)
                <input type="number" inputMode="decimal" min="0" step="0.01" value={demandMaxPrice} onChange={(event) => setDemandMaxPrice(event.target.value)} />
              </label>
            </div>
            <div className="wholesale-form-grid">
              <label className="field">Category (optional)
                <input value={demandCategory} onChange={(event) => setDemandCategory(event.target.value)} maxLength={100} placeholder="Food, building materials…" />
              </label>
              <label className="field">Needed by (optional)
                <input type="date" value={neededBy} onChange={(event) => setNeededBy(event.target.value)} />
              </label>
              <label className="field">Destination district
                <input value={demandDistrict} onChange={(event) => setDemandDistrict(event.target.value)} minLength={2} maxLength={120} required />
              </label>
              <label className="field">Town / city
                <input value={demandCity} onChange={(event) => setDemandCity(event.target.value)} minLength={2} maxLength={120} required />
              </label>
            </div>
            <label className="field">Extra requirements (optional)
              <textarea value={demandDescription} onChange={(event) => setDemandDescription(event.target.value)} rows={3} maxLength={1200} placeholder="Quality, packaging or delivery instructions" />
            </label>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Posting…" : "Find verified suppliers"}</button>
          </form>
        </section>
      </div>

      <section className="module-panel wholesale-panel">
        <div className="wholesale-section-heading">
          <div><p className="eyebrow">SUPPLIER INBOX</p><h2>Buyer requests matched to your supply</h2><p className="muted">Quotes are offers, not reservations. Availability is checked again before the seller accepts a trade.</p></div>
          <span className="wholesale-count">{snapshot?.supplierMatches.length ?? 0}</span>
        </div>
        {snapshot?.supplierMatches.map((view) => (
          <article className="wholesale-trade-card" key={view.match.id}>
            <div className="wholesale-trade-card-heading"><div><h3>{view.demand.title}</h3><p>{view.demand.quantity} {view.demand.unit} · {view.demand.city}, {view.demand.district}</p></div><span>{view.match.match_score}% match</span></div>
            <p className="muted">{view.demand.description || "No extra requirements supplied."}</p>
            <div className="wholesale-meta"><span>Buyer budget: {view.demand.max_unit_price === null ? "Not specified" : money(view.demand.max_unit_price, view.demand.currency) + " / " + view.demand.unit}</span><span>Your listing: {view.listing.product_name}</span><span>Available: {view.listing.available_quantity} {view.listing.product_unit}</span></div>
            {view.offer ? <p className="wholesale-helper">Your quotation: {view.offer.offered_quantity} {view.listing.product_unit} at {money(view.offer.unit_price, view.offer.currency)} · {view.offer.status}</p> : (
              isManager && verified ? <button className="button button-secondary" type="button" onClick={() => startOffer(view)}>Prepare quotation</button> : <p className="wholesale-helper">A verified supplier manager can respond to this request.</p>
            )}
            {offerDraft?.match.id === view.match.id ? (
              <form className="wholesale-offer-form" onSubmit={sendOffer}>
                <div className="wholesale-form-grid wholesale-form-grid-three">
                  <label className="field">Quantity
                    <input type="number" min="0.001" step="0.001" value={offerQuantity} onChange={(event) => setOfferQuantity(event.target.value)} required />
                  </label>
                  <label className="field">Price / unit
                    <input type="number" min="0" step="0.01" value={offerPrice} onChange={(event) => setOfferPrice(event.target.value)} required />
                  </label>
                  <label className="field">Lead time (days)
                    <input type="number" min="0" max="365" step="1" value={offerLeadTime} onChange={(event) => setOfferLeadTime(event.target.value)} required />
                  </label>
                </div>
                <label className="field">Quotation note (optional)
                  <textarea value={offerNote} onChange={(event) => setOfferNote(event.target.value)} maxLength={1000} rows={2} />
                </label>
                <div className="wholesale-actions">
                  <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Sending…" : "Send quotation"}</button>
                  <button className="button button-secondary" type="button" onClick={() => setOfferDraft(null)}>Cancel</button>
                </div>
              </form>
            ) : null}
          </article>
        ))}
        {!loading && !snapshot?.supplierMatches.length ? <p className="wholesale-helper">No matching buyer requests yet. Keep your verified supply listings up to date.</p> : null}
      </section>

      <section className="module-panel wholesale-panel">
        <div className="wholesale-section-heading"><div><p className="eyebrow">YOUR BUYER REQUESTS</p><h2>Quotations received</h2><p className="muted">Compare price, quantity and lead time. Selecting an offer asks the supplier to confirm availability; it does not place an order.</p></div></div>
        {(snapshot?.buyerOffers ?? []).map(({ offer, listing, seller }) => (
          <article className="wholesale-trade-card" key={offer.id}>
            <div className="wholesale-trade-card-heading"><div><h3>{listing.product_name}</h3><p>{seller?.public_name ?? "Verified supplier"} · {seller?.city || seller?.district || seller?.country_code || "Location not supplied"}</p></div><span>{offer.status.replaceAll("_", " ")}</span></div>
            <div className="wholesale-meta"><span>{offer.offered_quantity} {listing.product_unit}</span><span>{money(offer.unit_price, offer.currency)} / {listing.product_unit}</span><span>Lead time: {offer.lead_time_days} days</span><span>Listing updated: {new Date(listing.updated_at).toLocaleDateString("en-UG")}</span></div>
            {offer.notes ? <p className="muted">{offer.notes}</p> : null}
            {offer.status === "sent" ? <button className="button button-primary" type="button" onClick={() => void runTradeAction(offer.id, "select")} disabled={Boolean(workingId)}>Select this quotation</button> : null}
          </article>
        ))}
        {!loading && !snapshot?.buyerOffers.length ? <p className="wholesale-helper">No quotations have arrived yet. Your buyer requests stay open while suppliers respond.</p> : null}
      </section>

      <section className="module-panel wholesale-panel">
        <div className="wholesale-section-heading"><div><p className="eyebrow">AGREEMENTS & DELIVERY</p><h2>Trade agreements</h2><p className="muted">The supplier arranges delivery. Payments, dispatch and actual receipt remain separate states.</p></div><span className="wholesale-count">{allAgreements.length}</span></div>
        {allAgreements.map((agreement) => {
          const buyerSide = agreement.buyer_user_id === userId;
          return (
            <article className="wholesale-trade-card" key={agreement.id}>
              <div className="wholesale-trade-card-heading"><div><h3>{agreement.product_name_snapshot}</h3><p>{agreement.agreement_number} · {buyerSide ? "Buyer" : "Supplier"} · {agreement.quantity} {agreement.unit}</p></div><span>{statusText(agreement.status)}</span></div>
              <div className="wholesale-meta"><span>{money(Number(agreement.quantity) * Number(agreement.unit_price), agreement.currency)} total</span><span>{money(agreement.unit_price, agreement.currency)} / {agreement.unit}</span><span>Lead time: {agreement.lead_time_days} days</span>{agreement.order_number ? <span>Order {agreement.order_number}</span> : null}</div>
              {agreement.supplier_note ? <p className="muted">Supplier note: {agreement.supplier_note}</p> : null}
              <div className="wholesale-actions">
                {agreement.status === "awaiting_supplier" && !buyerSide ? <>
                  <button className="button button-primary" type="button" onClick={() => void runTradeAction(agreement.id, "accept")} disabled={Boolean(workingId)}>Accept availability</button>
                  <button className="button button-secondary" type="button" onClick={() => void runTradeAction(agreement.id, "decline")} disabled={Boolean(workingId)}>Decline</button>
                </> : null}
                {agreement.status === "awaiting_buyer" && buyerSide ? <button className="button button-primary" type="button" onClick={() => void runTradeAction(agreement.id, "confirm")} disabled={Boolean(workingId)}>Confirm trade</button> : null}
                {agreement.status === "confirmed" && !buyerSide ? <button className="button button-primary" type="button" onClick={() => void runTradeAction(agreement.id, "dispatch")} disabled={Boolean(workingId)}>Mark dispatched</button> : null}
                {agreement.status === "confirmed" && buyerSide ? <button className="button button-secondary" type="button" onClick={() => void startPayment(agreement)} disabled={Boolean(workingId)}>{workingId === agreement.id ? "Preparing checkout…" : "Pay supplier securely"}</button> : null}
                {agreement.status === "dispatched" && buyerSide ? <button className="button button-primary" type="button" onClick={() => void runTradeAction(agreement.id, "received")} disabled={Boolean(workingId)}>Confirm goods received</button> : null}
                {((agreement.status === "awaiting_supplier" || agreement.status === "awaiting_buyer") && buyerSide) ||
                  (agreement.status === "awaiting_buyer" && !buyerSide) ? (
                  <button className="button button-secondary" type="button" onClick={() => void runTradeAction(agreement.id, "cancel")} disabled={Boolean(workingId)}>Cancel agreement</button>
                ) : null}
              </div>
              {agreement.status === "confirmed" && buyerSide ? <p className="wholesale-helper">Payment is optional until the supplier has connected an approved live merchant account. XiAV does not hold buyer funds.</p> : null}
            </article>
          );
        })}
        {!allAgreements.length ? <p className="wholesale-helper">No agreements yet. Choose a supplier quotation to begin the confirmation process.</p> : null}
      </section>

      <section className="module-panel wholesale-panel">
        <div className="wholesale-section-heading"><div><p className="eyebrow">IN-APP UPDATES</p><h2>Trade notifications</h2><p className="muted">Notifications do not reveal buyer contact details.</p></div></div>
        {(snapshot?.notifications ?? []).map((item) => (
          <article className="wholesale-notification" key={item.id}>
            <div><strong>{item.title}</strong><p>{item.message}</p></div>
            <small>{new Date(item.created_at).toLocaleDateString("en-UG")}</small>
          </article>
        ))}
        {!snapshot?.notifications.length ? <p className="wholesale-helper">Trade updates will appear here when buyers and suppliers interact with your published supply.</p> : null}
      </section>
      <div className="wholesale-footer-note">Supplier delivery is the default responsibility. XiAV does not reserve stock when a request or quotation is submitted; supply is validated again before confirmation, and stock is recorded when the buyer confirms receipt.</div>
    </div>
  );
}
