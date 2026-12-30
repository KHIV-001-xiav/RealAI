import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";
import { ActionButton, Badge, EmptyState, Field, PageScroll, Panel, SectionTitle, palette } from "./ui";
import { formatMoney, resolveCurrency } from "../../../../src/lib/cash-book/totals";

type Workspace = { id: string; name: string; country_code: string; default_currency: string; role: string };
type Product = { id: string; name: string; sku: string; category: string | null; unit: string; selling_price: number; reorder_level: number };
type Profile = { organization_id: string; public_name: string; about: string; country_code: string; district: string; city: string; operating_areas: string[]; is_published: boolean; accepts_demand: boolean };
type Listing = { id: string; organization_id: string; product_id: string; available_quantity: number | string; minimum_order_quantity: number | string; asking_price: number | string; currency: string; lead_time_days: number; is_active: boolean; product_name: string; product_category: string; product_unit: string };
type Demand = { id: string; user_id?: string; title: string; description: string; category: string; quantity: number | string; unit: string; max_unit_price: number | string | null; currency: string; country_code: string; district: string; city: string; needed_by: string | null; status: string; created_at: string };
type Match = { id: string; demand_id: string; listing_id: string; organization_id: string; match_score: number; match_reasons: string[] };
type SupplierOffer = { id: string; demand_match_id: string; demand_id: string; listing_id: string; organization_id: string; offered_quantity: number | string; unit_price: number | string; currency: string; lead_time_days: number; notes: string; status: string; created_at: string };
type Agreement = { id: string; agreement_number: string; demand_id: string; offer_id: string; buyer_user_id: string; supplier_organization_id: string; product_name_snapshot: string; quantity: number | string; unit: string; unit_price: number | string; currency: string; lead_time_days: number; status: string; buyer_note: string; supplier_note: string; order_number: string | null; created_at: string };
type MatchView = { match: Match; demand: Demand; listing: Listing };
type Props = { workspace: Workspace; products: Product[]; stock: Record<string, number>; userId: string };

const canManage = (role: string) => ["owner", "admin", "manager"].includes(role);
const money = (value: number | string, currency: string) => formatMoney(Number(value) || 0, resolveCurrency(currency));
const dateLabel = (value: string | null) => {
  if (!value) return "Not specified";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
};
const numberInput = (value: string) => /^\d+(\.\d{1,3})?$/.test(value.trim()) && Number.isFinite(Number(value));
const errorText = (error: { code?: string; message?: string } | null) => {
  const code = error?.code ?? "";
  const msg = (error?.message ?? "").toLowerCase();
  if (code === "23505") return "This record already exists. Check your listing or request.";
  if (code === "42501" || msg.includes("permission")) return "Your workspace role does not allow this action.";
  if (msg.includes("stock")) return "The recorded stock is not enough for this listing or offer.";
  if (msg.includes("unit")) return "The product unit does not match the buyer's requested unit.";
  return "XiAV could not complete this action. Refresh and try again.";
};

export function TradeNetwork({ workspace, products, stock, userId }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ownListings, setOwnListings] = useState<Listing[]>([]);
  const [publicListings, setPublicListings] = useState<Listing[]>([]);
  const [matches, setMatches] = useState<MatchView[]>([]);
  const [myDemands, setMyDemands] = useState<Demand[]>([]);
  const [myOffers, setMyOffers] = useState<SupplierOffer[]>([]);
  const [supplierOffers, setSupplierOffers] = useState<SupplierOffer[]>([]);
  const [buyerAgreements, setBuyerAgreements] = useState<Agreement[]>([]);
  const [supplierAgreements, setSupplierAgreements] = useState<Agreement[]>([]);
  const [profileName, setProfileName] = useState(workspace.name);
  const [profileAbout, setProfileAbout] = useState("");
  const [profileDistrict, setProfileDistrict] = useState("");
  const [profileCity, setProfileCity] = useState("");
  const [profilePublished, setProfilePublished] = useState(false);
  const [acceptsDemand, setAcceptsDemand] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  const [showListingForm, setShowListingForm] = useState(false);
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
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [payingAgreementId, setPayingAgreementId] = useState<string | null>(null);
  const marketplacePaymentSite = process.env.EXPO_PUBLIC_XIAV_WEB_URL?.trim() ?? "";
  const marketplacePaymentsEnabled = ["https://xiav.business", "https://www.xiav.business"].includes(marketplacePaymentSite);

  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const listingById = useMemo(() => new Map(publicListings.map(l => [l.id, l])), [publicListings]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [profileResult, ownListingResult, listingsResult, ownDemandResult, buyerAgreementResult, supplierAgreementResult] = await Promise.all([
        supabase.from("business_network_profiles").select("organization_id,public_name,about,country_code,district,city,operating_areas,is_published,accepts_demand").eq("organization_id", workspace.id).maybeSingle(),
        supabase.from("business_supply_listings").select("id,organization_id,product_id,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active,product_name,product_category,product_unit").eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("business_supply_listings").select("id,organization_id,product_id,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,is_active,product_name,product_category,product_unit").eq("is_active", true).limit(100),
        supabase.rpc("list_my_demand_requests"),
        supabase.from("trade_agreements").select("id,agreement_number,demand_id,offer_id,buyer_user_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,order_number,created_at").eq("buyer_user_id", userId).order("created_at", { ascending: false }).limit(100),
        supabase.from("trade_agreements").select("id,agreement_number,demand_id,offer_id,buyer_user_id,supplier_organization_id,product_name_snapshot,quantity,unit,unit_price,currency,lead_time_days,status,buyer_note,supplier_note,order_number,created_at").eq("supplier_organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (ownListingResult.error) throw ownListingResult.error;
      if (listingsResult.error) throw listingsResult.error;
      if (ownDemandResult.error) throw ownDemandResult.error;
      if (buyerAgreementResult.error) throw buyerAgreementResult.error;
      if (supplierAgreementResult.error) throw supplierAgreementResult.error;

      const currentProfile = profileResult.data as Profile | null;
      setProfile(currentProfile);
      setProfileName(currentProfile?.public_name ?? workspace.name);
      setProfileAbout(currentProfile?.about ?? "");
      setProfileDistrict(currentProfile?.district ?? "");
      setProfileCity(currentProfile?.city ?? "");
      setProfilePublished(Boolean(currentProfile?.is_published));
      setAcceptsDemand(currentProfile?.accepts_demand ?? true);

      const ownRows = (ownListingResult.data ?? []) as Listing[];
      const publicRows = (listingsResult.data ?? []) as Listing[];
      const combinedListings = [...new Map([...ownRows, ...publicRows].map(l => [l.id, l])).values()];
      setOwnListings(ownRows);
      setPublicListings(combinedListings);

      const demandRows = (ownDemandResult.data ?? []) as Demand[];
      setMyDemands(demandRows);

      const [ownOfferResult, matchResult] = await Promise.all([
        demandRows.length
          ? supabase.from("supplier_offers").select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at").in("demand_id", demandRows.map(d => d.id)).order("created_at", { ascending: false }).limit(200)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("demand_matches").select("id,demand_id,listing_id,organization_id,match_score,match_reasons").eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (ownOfferResult.error) throw ownOfferResult.error;
      if (matchResult.error) throw matchResult.error;
      setMyOffers((ownOfferResult.data ?? []) as SupplierOffer[]);
      const matchRows = (matchResult.data ?? []) as Match[];
      const demandIds = [...new Set(matchRows.map(m => m.demand_id))];
      const [demandForMatch, supplierOfferResult] = await Promise.all([
        demandIds.length
          ? supabase.from("demand_requests").select("id,title,description,category,quantity,unit,max_unit_price,currency,country_code,district,city,needed_by,status,created_at").in("id", demandIds)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("supplier_offers").select("id,demand_match_id,demand_id,listing_id,organization_id,offered_quantity,unit_price,currency,lead_time_days,notes,status,created_at").eq("organization_id", workspace.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (demandForMatch.error) throw demandForMatch.error;
      if (supplierOfferResult.error) throw supplierOfferResult.error;
      const demandMap = new Map(((demandForMatch.data ?? []) as Demand[]).map(d => [d.id, d]));
      const combinedMap = new Map(combinedListings.map(l => [l.id, l]));
      setMatches(matchRows.flatMap(match => {
        const demand = demandMap.get(match.demand_id);
        const listing = combinedMap.get(match.listing_id);
        return demand && listing ? [{ match, demand, listing }] : [];
      }));
      setSupplierOffers((supplierOfferResult.data ?? []) as SupplierOffer[]);
      setBuyerAgreements((buyerAgreementResult.data ?? []) as Agreement[]);
      setSupplierAgreements((supplierAgreementResult.data ?? []) as Agreement[]);
    } catch {
      setNotice("XiAV could not refresh the Trade Network. Your records have not been changed.");
    } finally {
      setLoading(false);
    }
  }, [workspace.id, workspace.name, workspace.role, userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const saveProfile = async () => {
    if (!canManage(workspace.role)) return setNotice("Only owners, administrators and managers can publish a supplier profile.");
    const name = profileName.trim(), district = profileDistrict.trim(), city = profileCity.trim();
    if (name.length < 2 || name.length > 120 || district.length < 2 || city.length < 2 || profileAbout.trim().length > 700) {
      setNotice("Enter a public business name, district and city. The description must be 700 characters or fewer.");
      return;
    }
    setSaving(true); setNotice("");
    try {
      const { error } = await supabase.from("business_network_profiles").upsert({
        organization_id: workspace.id,
        public_name: name,
        about: profileAbout.trim(),
        country_code: workspace.country_code || "UG",
        district, city,
        operating_areas: [district, city],
        is_published: profilePublished,
        accepts_demand: acceptsDemand,
        updated_at: new Date().toISOString(),
      }, { onConflict: "organization_id" });
      if (error) throw error;
      setNotice(profilePublished ? "Your supplier profile is published." : "Supplier profile saved.");
      setShowProfile(false);
      await refresh();
    } catch (error) { setNotice(errorText(error as { code?: string; message?: string })); }
    finally { setSaving(false); }
  };

  const createListing = async () => {
    if (!canManage(workspace.role)) return setNotice("Only owners, administrators and managers can publish supply listings.");
    const product = productById.get(selectedProductId);
    const available = Number(availableQuantity), minimum = Number(minimumQuantity), price = Number(askingPrice), days = Number(leadTime);
    if (!profile?.is_published || !profile.accepts_demand) return setNotice("Publish your supplier profile and enable demand before adding supply.");
    if (!product || !numberInput(availableQuantity) || !numberInput(minimumQuantity) || !numberInput(askingPrice) ||
        available <= 0 || minimum <= 0 || minimum > available || price < 0 || available > (stock[product.id] ?? 0) ||
        !Number.isInteger(days) || days < 0 || days > 365) {
      setNotice("Check the product, quantities, price and lead time. Listed quantity cannot exceed recorded stock.");
      return;
    }
    setSaving(true); setNotice("");
    try {
      const { error } = await supabase.from("business_supply_listings").insert({
        organization_id: workspace.id,
        product_id: product.id,
        available_quantity: available,
        minimum_order_quantity: minimum,
        asking_price: price,
        currency: resolveCurrency(workspace.default_currency),
        lead_time_days: days,
        is_active: true,
        product_name: product.name,
        product_category: product.category ?? "",
        product_unit: product.unit,
      });
      if (error) throw error;
      setShowListingForm(false); setSelectedProductId(""); setAvailableQuantity(""); setMinimumQuantity("1"); setAskingPrice(""); setLeadTime("0");
      setNotice("Supply listing published. XiAV will match it against open buyer requests.");
      await refresh();
    } catch (error) { setNotice(errorText(error as { code?: string; message?: string })); }
    finally { setSaving(false); }
  };

  const createDemand = async () => {
    const title = demandTitle.trim(), district = demandDistrict.trim(), city = demandCity.trim();
    const quantity = Number(demandQuantity), maxPrice = demandMaxPrice.trim() ? Number(demandMaxPrice) : null;
    if (title.length < 3 || title.length > 160 || district.length < 2 || city.length < 2 ||
        !numberInput(demandQuantity) || quantity <= 0 || demandUnit.trim().length < 1 || demandUnit.trim().length > 24 ||
        (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) || demandDescription.length > 1200 ||
        demandCategory.length > 100) {
      setNotice("Enter the product, quantity, unit, district and city. Check the optional budget and description.");
      return;
    }
    setSaving(true); setNotice("");
    try {
      const { error } = await supabase.from("demand_requests").insert({
        title, description: demandDescription.trim(), category: demandCategory.trim(),
        quantity, unit: demandUnit.trim(), max_unit_price: maxPrice,
        currency: resolveCurrency(workspace.default_currency),
        country_code: workspace.country_code || "UG",
        district, city,
        needed_by: neededBy.trim() || null,
      });
      if (error) throw error;
      setDemandTitle(""); setDemandCategory(""); setDemandDescription(""); setDemandQuantity("");
      setDemandMaxPrice(""); setNeededBy("");
      setNotice("Buyer request posted. XiAV has matched it against currently published supplier listings.");
      await refresh();
    } catch (error) { setNotice(errorText(error as { code?: string; message?: string })); }
    finally { setSaving(false); }
  };

  const startOffer = (view: MatchView) => {
    const quantity = Math.min(Number(view.demand.quantity), Number(view.listing.available_quantity));
    setOfferDraft(view);
    setOfferQuantity(String(quantity));
    setOfferPrice(String(view.listing.asking_price));
    setOfferLeadTime(String(view.listing.lead_time_days));
    setOfferNote("");
  };

  const sendOffer = async () => {
    if (!offerDraft) return;
    const quantity = Number(offerQuantity), price = Number(offerPrice), days = Number(offerLeadTime);
    if (!numberInput(offerQuantity) || quantity <= 0 || quantity > Number(offerDraft.listing.available_quantity) ||
        quantity < Number(offerDraft.listing.minimum_order_quantity) || !Number.isFinite(price) || price < 0 ||
        !Number.isInteger(days) || days < 0 || days > 365 || offerNote.trim().length > 1000) {
      setNotice("Check offer quantity, price and delivery lead time against the listing requirements.");
      return;
    }
    setSaving(true); setNotice("");
    try {
      const { error } = await supabase.from("supplier_offers").insert({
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
      if (error) throw error;
      setOfferDraft(null);
      setNotice("Your quotation was sent to the buyer. It is not an accepted order.");
      await refresh();
    } catch (error) { setNotice(errorText(error as { code?: string; message?: string })); }
    finally { setSaving(false); }
  };

  const runTradeAction = async (id: string, action: "select" | "decline" | "accept" | "confirm" | "dispatch" | "received") => {
    setWorkingId(id); setNotice("");
    try {
      let error: { message?: string } | null = null;
      if (action === "select") {
        const result = await supabase.rpc("select_trade_offer", { p_offer_id: id }); error = result.error;
      } else if (action === "decline" || action === "accept") {
        const result = await supabase.rpc("respond_trade_agreement", { p_agreement_id: id, p_accept: action === "accept", p_note: "" }); error = result.error;
      } else if (action === "confirm") {
        const result = await supabase.rpc("confirm_trade_agreement", { p_agreement_id: id }); error = result.error;
      } else if (action === "dispatch") {
        const result = await supabase.rpc("dispatch_trade_agreement", { p_agreement_id: id }); error = result.error;
      } else {
        const result = await supabase.rpc("confirm_trade_receipt", { p_agreement_id: id }); error = result.error;
      }
      if (error) throw new Error(errorText(error));
      const messages = {
        select: "Offer selected. The supplier must now respond.",
        decline: "You declined this trade agreement.",
        accept: "Supplier accepted. The buyer can review and confirm the agreement.",
        confirm: "Agreement confirmed. A confirmed, unpaid supplier order was created; no payment was collected.",
        dispatch: "Supplier marked the order as dispatched.",
        received: "Receipt confirmed. The supplier's stock ledger and order status were updated.",
      };
      setNotice(messages[action]);
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Trade action could not be completed."); }
    finally { setWorkingId(null); }
  };

  const confirmAction = (agreement: Agreement, action: "decline" | "accept" | "confirm" | "dispatch" | "received") => {
    const copy = {
      decline: ["Decline trade agreement?", "The buyer will be notified that the supplier declined."],
      accept: ["Accept trade agreement?", "This confirms supplier availability. It does not collect payment or dispatch goods."],
      confirm: ["Confirm this trade agreement?", "XiAV will create a confirmed, unpaid order in the supplier's workspace and close this buyer request. It does not collect payment or dispatch goods."],
      dispatch: ["Mark goods as dispatched?", "Only do this after the supplier has physically handed the goods to the carrier or buyer."],
      received: ["Confirm goods received?", "This will complete the agreement, mark the supplier order fulfilled and deduct the agreed quantity from the supplier's stock ledger. Only continue after the buyer has actually received the goods."],
    }[action];
    Alert.alert(copy[0], copy[1], [
      { text: "Cancel", style: "cancel" },
      { text: action === "decline" ? "Decline" : action === "received" ? "Confirm receipt" : action === "confirm" ? "Confirm agreement" : action === "dispatch" ? "Mark dispatched" : "Accept", style: action === "decline" ? "destructive" : "default", onPress: () => void runTradeAction(agreement.id, action) },
    ]);
  };


  const payTradeAgreement = async (agreement: Agreement) => {
    if (payingAgreementId) return;
    setPayingAgreementId(agreement.id);
    setNotice("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) {
        throw new Error("Your XiAV session has expired. Sign in again.");
      }

      const siteUrl = process.env.EXPO_PUBLIC_XIAV_WEB_URL?.trim() ?? "";
      if (!siteUrl) {
        throw new Error("Secure online marketplace checkout is not configured in this internal test build.");
      }
      const site = new URL(siteUrl);
      if (site.protocol !== "https:") {
        throw new Error("XiAV secure checkout is unavailable. Open the official XiAV website and try again.");
      }
      const endpoint = new URL("/api/payments/trade-agreement", site);
      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ agreementId: agreement.id }),
      });
      const payload = await response.json() as { ok?: boolean; message?: string; url?: string };
      if (!response.ok || payload.ok !== true || typeof payload.url !== "string") {
        throw new Error(payload.message || "XiAV could not prepare the supplier's checkout.");
      }

      const checkout = new URL(payload.url);
      if (
        checkout.protocol !== "https:" ||
        !["xiav.business", "www.xiav.business"].includes(checkout.hostname)
      ) {
        throw new Error("XiAV returned an unexpected checkout address. No payment was started.");
      }
      await Linking.openURL(checkout.toString());
      setNotice("Secure supplier checkout opened. Complete payment with your chosen provider; XiAV records payment only after the provider verifies it.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "XiAV could not open secure checkout. No payment was taken.");
    } finally {
      setPayingAgreementId(null);
    }
  };

  const confirmMarketplacePayment = (agreement: Agreement) => {
    const total = Number(agreement.quantity) * Number(agreement.unit_price);
    Alert.alert(
      "Continue to secure payment?",
      "Agreed total: " + money(total, agreement.currency) +
        ". Payment goes directly to the supplier's connected merchant account. XiAV never holds the money, and you will confirm the payment with the provider.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Continue", onPress: () => void payTradeAgreement(agreement) },
      ],
    );
  };

  return (
    <PageScroll>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>BUYERS & SUPPLIERS</Text>
        <Text style={styles.title}>Trade Network</Text>
        <Text style={styles.subtitle}>Post what your business needs, publish verified available supply, and manage quotations with clear human approvals.</Text>
      </View>
      {notice ? <Pressable style={styles.notice} onPress={() => setNotice("")}><Text style={styles.noticeText}>{notice}</Text><Text style={styles.dismiss}>×</Text></Pressable> : null}

      <Panel>
        <View style={styles.row}><Text style={styles.panelTitle}>Supplier profile</Text><Badge tone={profile?.is_published ? "green" : "neutral"}>{profile?.is_published ? "Published" : "Not published"}</Badge></View>
        <Text style={styles.body}>{profile?.public_name ?? workspace.name} · {profile?.city ?? "Add a city"} · {profile?.district ?? "Add a district"}</Text>
        <Text style={styles.helper}>A published profile helps matching buyers understand who is offering the goods.</Text>
        <ActionButton title={profile ? "Edit supplier profile" : "Set up supplier profile"} onPress={() => setShowProfile(v => !v)} variant="secondary" compact/>
        {showProfile ? <>
          <Field label="PUBLIC BUSINESS NAME" value={profileName} onChangeText={setProfileName} placeholder="Business or farm name"/>
          <Field label="ABOUT YOUR BUSINESS" value={profileAbout} onChangeText={setProfileAbout} placeholder="What do you supply?" multiline/>
          <Field label="DISTRICT" value={profileDistrict} onChangeText={setProfileDistrict} placeholder="e.g. Manafwa"/>
          <Field label="CITY / TOWN" value={profileCity} onChangeText={setProfileCity} placeholder="e.g. Mbale"/>
          <View style={styles.switchLine}><View style={{ flex: 1 }}><Text style={styles.label}>Publish profile</Text><Text style={styles.helper}>Other signed-in businesses can see it.</Text></View><Text onPress={() => setProfilePublished(v => !v)} style={styles.switchText}>{profilePublished ? "ON" : "OFF"}</Text></View>
          <View style={styles.switchLine}><View style={{ flex: 1 }}><Text style={styles.label}>Accept buyer requests</Text><Text style={styles.helper}>Allow matching against your active listings.</Text></View><Text onPress={() => setAcceptsDemand(v => !v)} style={styles.switchText}>{acceptsDemand ? "ON" : "OFF"}</Text></View>
          <ActionButton title="Save supplier profile" onPress={() => void saveProfile()} loading={saving}/>
        </> : null}
      </Panel>

      <SectionTitle title="Your available supply" detail="Only list goods you have physically counted in your stock records."/>
      {canManage(workspace.role) ? <ActionButton title="+ List supply" onPress={() => setShowListingForm(v => !v)} variant="secondary" compact/> : null}
      {showListingForm ? <Panel>
        <Text style={styles.helper}>Publish your profile and enable buyer requests before adding a listing.</Text>
        <Text style={styles.label}>Choose a product</Text>
        {products.map(p => <Pressable key={p.id} style={[styles.pickRow, selectedProductId === p.id && styles.pickActive]} onPress={() => setSelectedProductId(p.id)}><View style={{ flex: 1 }}><Text style={styles.productName}>{p.name}</Text><Text style={styles.helper}>{p.sku} · {stock[p.id] ?? 0} {p.unit} recorded</Text></View>{selectedProductId === p.id ? <Badge tone="green">Selected</Badge> : null}</Pressable>)}
        <Field label="AVAILABLE QUANTITY" value={availableQuantity} onChangeText={setAvailableQuantity} placeholder="Only physically available quantity" keyboardType="decimal-pad"/>
        <Field label="MINIMUM ORDER QUANTITY" value={minimumQuantity} onChangeText={setMinimumQuantity} placeholder="1" keyboardType="decimal-pad"/>
        <Field label={"ASKING PRICE PER "+(productById.get(selectedProductId)?.unit ?? "UNIT")} value={askingPrice} onChangeText={setAskingPrice} placeholder="0" keyboardType="decimal-pad"/>
        <Field label="LEAD TIME (DAYS)" value={leadTime} onChangeText={setLeadTime} placeholder="0" keyboardType="number-pad"/>
        <ActionButton title="Publish supply listing" onPress={() => void createListing()} loading={saving}/>
      </Panel> : null}
      {ownListings.length ? ownListings.map(listing => <Panel key={listing.id}><View style={styles.row}><Text style={styles.productName}>{listing.product_name}</Text><Badge tone={listing.is_active ? "green" : "neutral"}>{listing.is_active ? "Active" : "Inactive"}</Badge></View><Text style={styles.body}>{Number(listing.available_quantity).toLocaleString("en-UG")} {listing.product_unit} · minimum {Number(listing.minimum_order_quantity).toLocaleString("en-UG")}</Text><Text style={styles.body}>{money(listing.asking_price, listing.currency)} · {listing.lead_time_days} day lead time</Text></Panel>) : <Panel><EmptyState title="No supply listings yet" detail="Set up your supplier profile and publish available goods to enter the Trade Network."/></Panel>}

      <SectionTitle title="Matched buyer requests" detail="XiAV matches by product, unit, available quantity, budget and location. Matches are suggestions, not guarantees."/>
      {matches.length ? matches.map(view => {
        const existing = supplierOffers.find(o => o.demand_match_id === view.match.id && o.status === "sent");
        return <Panel key={view.match.id}>
          <View style={styles.row}><Text style={styles.panelTitle}>{view.demand.title}</Text><Badge tone="blue">{view.match.match_score}% match</Badge></View>
          <Text style={styles.body}>{Number(view.demand.quantity).toLocaleString("en-UG")} {view.demand.unit} · {view.demand.city}, {view.demand.district}</Text>
          <Text style={styles.body}>Budget: {view.demand.max_unit_price == null ? "Not specified" : money(view.demand.max_unit_price, view.demand.currency)} per unit</Text>
          <Text style={styles.body}>Your matched supply: {view.listing.product_name} · {Number(view.listing.available_quantity).toLocaleString("en-UG")} {view.listing.product_unit}</Text>
          {view.match.match_reasons?.map(reason => <Text style={styles.helper} key={reason}>• {reason}</Text>)}
          {view.demand.status === "open" && !existing ? <ActionButton title="Prepare quotation" onPress={() => startOffer(view)} compact/> : <Text style={styles.helper}>{existing ? "You have already sent a quotation for this match." : "This request is no longer open."}</Text>}
        </Panel>;
      }) : <Panel><EmptyState title="No matched requests yet" detail="New buyer requests will appear when your published supplier profile and active listings match their requirements."/></Panel>}
      {offerDraft ? <Panel>
        <Text style={styles.panelTitle}>Quotation for {offerDraft.demand.title}</Text>
        <Field label={"QUANTITY ("+offerDraft.demand.unit+")"} value={offerQuantity} onChangeText={setOfferQuantity} keyboardType="decimal-pad"/>
        <Field label={"PRICE PER "+offerDraft.demand.unit+" ("+offerDraft.listing.currency+")"} value={offerPrice} onChangeText={setOfferPrice} keyboardType="decimal-pad"/>
        <Field label="LEAD TIME (DAYS)" value={offerLeadTime} onChangeText={setOfferLeadTime} keyboardType="number-pad"/>
        <Field label="NOTE (OPTIONAL)" value={offerNote} onChangeText={setOfferNote} multiline/>
        <ActionButton title="Send quotation" onPress={() => void sendOffer()} loading={saving}/>
        <ActionButton title="Cancel" onPress={() => setOfferDraft(null)} variant="quiet"/>
      </Panel> : null}

      <SectionTitle title="Buyer requests" detail="Post a requirement. XiAV automatically looks for matching published supply."/>
      <Panel>
        <Field label="WHAT DO YOU NEED?" value={demandTitle} onChangeText={setDemandTitle} placeholder="e.g. Maize grain"/>
        <Field label="CATEGORY" value={demandCategory} onChangeText={setDemandCategory} placeholder="e.g. Cereals"/>
        <Field label="QUANTITY" value={demandQuantity} onChangeText={setDemandQuantity} placeholder="e.g. 500" keyboardType="decimal-pad"/>
        <Field label="UNIT" value={demandUnit} onChangeText={setDemandUnit} placeholder="kg / bags / tonnes"/>
        <Field label="MAXIMUM PRICE PER UNIT (OPTIONAL)" value={demandMaxPrice} onChangeText={setDemandMaxPrice} placeholder="Leave blank for no limit" keyboardType="decimal-pad"/>
        <Field label="DISTRICT" value={demandDistrict} onChangeText={setDemandDistrict} placeholder="Where you need delivery"/>
        <Field label="CITY / TOWN" value={demandCity} onChangeText={setDemandCity} placeholder="e.g. Kampala"/>
        <Field label="NEEDED BY (YYYY-MM-DD, OPTIONAL)" value={neededBy} onChangeText={setNeededBy} placeholder="2027-01-15"/>
        <Field label="ADDITIONAL REQUIREMENTS (OPTIONAL)" value={demandDescription} onChangeText={setDemandDescription} placeholder="Quality, packaging, delivery requirements" multiline/>
        <Text style={styles.helper}>Buyer requests use your workspace currency and country. Posting a request does not place an order or make a purchase commitment.</Text>
        <ActionButton title="Post buyer request" onPress={() => void createDemand()} loading={saving}/>
      </Panel>
      {myDemands.length ? myDemands.map(demand => <Panel key={demand.id}><View style={styles.row}><Text style={styles.productName}>{demand.title}</Text><Badge tone={demand.status === "open" ? "green" : "neutral"}>{demand.status}</Badge></View><Text style={styles.body}>{Number(demand.quantity).toLocaleString("en-UG")} {demand.unit} · {demand.city}, {demand.district}</Text><Text style={styles.helper}>Needed by {dateLabel(demand.needed_by)}</Text></Panel>) : <Text style={styles.helper}>You have not posted a buyer request yet.</Text>}

      <SectionTitle title="Quotations received" detail="Compare supplier quotations and select one to start a trade agreement."/>
      {myOffers.length ? myOffers.map(offer => {
        const demand = myDemands.find(d => d.id === offer.demand_id);
        const listing = listingById.get(offer.listing_id);
        const existing = buyerAgreements.find(a => a.offer_id === offer.id);
        return <Panel key={offer.id}>
          <View style={styles.row}><Text style={styles.productName}>{demand?.title ?? "Buyer request"}</Text><Badge tone={offer.status === "sent" ? "blue" : "neutral"}>{offer.status}</Badge></View>
          <Text style={styles.body}>{Number(offer.offered_quantity).toLocaleString("en-UG")} {demand?.unit ?? ""} at {money(offer.unit_price, offer.currency)} per unit</Text>
          <Text style={styles.body}>{offer.lead_time_days} day lead time · {offer.notes || "No note"}</Text>
          {existing ? <Text style={styles.helper}>Trade agreement {existing.agreement_number}: {existing.status}</Text> : offer.status === "sent" ? <ActionButton title="Select this quotation" onPress={() => Alert.alert("Select supplier quotation?", "This starts a trade agreement. The supplier must still accept before you confirm the order.", [{ text: "Cancel", style: "cancel" }, { text: "Select quotation", onPress: () => void runTradeAction(offer.id, "select") }])} compact/> : null}
          {!listing ? <Text style={styles.helper}>Supplier's current catalogue may have changed since this quote was sent.</Text> : null}
        </Panel>;
      }) : <Panel><EmptyState title="No quotations yet" detail="When suppliers match your request and send a quotation, it will appear here."/></Panel>}

      <SectionTitle title="Trade agreements" detail="Each stage requires an explicit action from the buyer or supplier."/>
      {[...buyerAgreements.map(a => ({ agreement: a, side: "buyer" as const })), ...supplierAgreements.filter(a => !buyerAgreements.some(b => b.id === a.id)).map(a => ({ agreement: a, side: "supplier" as const }))].map(({ agreement, side }) => (
        <Panel key={agreement.id}>
          <View style={styles.row}><Text style={styles.panelTitle}>{agreement.agreement_number}</Text><Badge tone={agreement.status === "completed" ? "green" : agreement.status.includes("declined") ? "red" : "amber"}>{agreement.status.replace(/_/g, " ")}</Badge></View>
          <Text style={styles.productName}>{agreement.product_name_snapshot}</Text>
          <Text style={styles.body}>{Number(agreement.quantity).toLocaleString("en-UG")} {agreement.unit} · {money(agreement.unit_price, agreement.currency)} per unit</Text>
          <Text style={styles.body}>Agreed total: {money(Number(agreement.quantity) * Number(agreement.unit_price), agreement.currency)}</Text>
          <Text style={styles.helper}>{agreement.lead_time_days} day lead time · {agreement.order_number ? "Supplier order "+agreement.order_number : "No supplier order yet"}</Text>
          {side === "supplier" && agreement.status === "awaiting_supplier" ? <View style={styles.actionRow}><View style={{ flex: 1 }}><ActionButton title="Accept" onPress={() => confirmAction(agreement, "accept")} compact disabled={workingId !== null || payingAgreementId !== null} /></View><View style={{ flex: 1 }}><ActionButton title="Decline" onPress={() => confirmAction(agreement, "decline")} variant="danger" compact disabled={workingId !== null || payingAgreementId !== null}/></View></View> : null}
          {side === "buyer" && agreement.status === "awaiting_buyer" ? <ActionButton title="Confirm agreement" onPress={() => confirmAction(agreement, "confirm")} compact disabled={workingId !== null || payingAgreementId !== null}/> : null}
          {side === "supplier" && agreement.status === "confirmed" ? <ActionButton title="Mark dispatched" onPress={() => confirmAction(agreement, "dispatch")} compact disabled={workingId !== null || payingAgreementId !== null}/> : null}
          {side === "buyer" && agreement.status === "dispatched" ? <ActionButton title="Confirm goods received" onPress={() => confirmAction(agreement, "received")} compact disabled={workingId !== null || payingAgreementId !== null}/> : null}
          {side === "buyer" && ["confirmed", "dispatched"].includes(agreement.status) ? <>
            <ActionButton
              title={!marketplacePaymentsEnabled ? "Pay supplier — production app" : payingAgreementId === agreement.id ? "Preparing secure checkout..." : "Pay supplier"}
              onPress={() => confirmMarketplacePayment(agreement)}
              compact
              disabled={!marketplacePaymentsEnabled || workingId !== null || payingAgreementId !== null}
            />
            <Text style={styles.helper}>{marketplacePaymentsEnabled
              ? "Pay through the supplier's active live provider. Funds go directly to the supplier; XiAV never holds them. Payment is recorded only after provider verification."
              : "Online marketplace checkout is enabled in the production XiAV app. This internal test build uses the development database."}</Text>
          </> : null}
          {side === "supplier" && agreement.status === "awaiting_buyer" ? <Text style={styles.helper}>Waiting for the buyer to confirm the agreement. No payment has been collected.</Text> : null}
          {side === "buyer" && agreement.status === "confirmed" ? <Text style={styles.helper}>Your supplier order is confirmed. You can pay the supplier now; dispatch and goods receipt remain separate confirmations.</Text> : null}
        </Panel>
      ))}
      <ActionButton title="Refresh Trade Network" onPress={() => void refresh()} variant="secondary" disabled={loading || saving || workingId !== null || payingAgreementId !== null}/>
      <Text style={styles.footer}>Trade matching is based on the information businesses publish. Verify quality, delivery, identity and terms directly. XiAV does not hold funds or guarantee a supplier.</Text>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6, marginTop: 5 },
  eyebrow: { color: palette.cyan, fontSize: 9, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: palette.text, fontSize: 29, fontWeight: "900", letterSpacing: -0.8 },
  subtitle: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  panelTitle: { color: palette.text, fontSize: 15, fontWeight: "800" },
  productName: { color: palette.text, fontSize: 13, fontWeight: "800" },
  body: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  helper: { color: palette.subtle, fontSize: 10, lineHeight: 15 },
  label: { color: palette.text, fontSize: 12, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  actionRow: { flexDirection: "row", gap: 9, paddingTop: 5 },
  pickRow: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: 11, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.background },
  pickActive: { borderColor: palette.cyan, backgroundColor: "rgba(72,213,213,.08)" },
  switchLine: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: palette.line },
  switchText: { color: palette.cyan, fontSize: 12, fontWeight: "900", padding: 10 },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(72,213,213,.25)", backgroundColor: "rgba(72,213,213,.08)" },
  noticeText: { flex: 1, color: palette.text, fontSize: 11, lineHeight: 16 },
  dismiss: { color: palette.muted, fontSize: 22 },
  footer: { color: palette.subtle, fontSize: 10, lineHeight: 16, paddingVertical: 6 },
});
