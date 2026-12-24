"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { recordAuditEvent } from "@/lib/audit";
import { createApprovalRequest } from "@/app/dashboard/approval-actions";
import { createProductWithApproval, updateProductPhotoWithApproval } from "@/app/dashboard/agent-actions";
import { sendResendEmail } from "@/lib/email/resend";
import { parseListingInstruction, buildAdCaption } from "@/lib/listing/draft";
import { suggestRider, type RiderChoice } from "@/lib/delivery/suggest-rider";
import { siteOrigin, whatsappClickToChat } from "@/lib/whatsapp";
import { newPublicToken } from "@/lib/tokens/public-access";
import { asLatLng } from "@/lib/maps/geo";
import { resolveCurrency } from "@/lib/money/currency";
import { getRequestLocale } from "@/lib/i18n/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type LoopResult = {
  ok: boolean;
  message: string;
  approvalId?: string;
  whatsappUrl?: string | null;
  publicUrl?: string;
  adCaption?: string;
  shareUrl?: string;
};

async function requireUser() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "XiAV is not connected to its business database." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") {
    return { ok: false as const, message: "Your session has expired. Sign in again." };
  }
  return { ok: true as const, supabase, userId };
}

async function membershipRole(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  userId: string,
) {
  const [{ data: membership }, { data: workspace }] = await Promise.all([
    supabase.from("organization_members").select("role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
    supabase.from("organizations").select("is_archived,default_currency,name,slug").eq("id", organizationId).maybeSingle(),
  ]);
  if (!membership || workspace?.is_archived !== false) return null;
  return { role: membership.role as string, workspace };
}

export async function saveShopSupplier(input: {
  organizationId: string;
  name: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  suppliesWhat?: string;
  usualPrice?: number | null;
  leadTimeDays?: number;
  kind?: "raw_material" | "finished_goods" | "both";
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  const organizationId = input.organizationId.trim();
  const name = input.name.trim();
  if (!UUID_PATTERN.test(organizationId) || name.length < 1 || name.length > 160) {
    return { ok: false, message: "Enter the supplier name." };
  }
  const access = await membershipRole(auth.supabase, organizationId, auth.userId);
  if (!access || !["owner", "admin", "manager", "staff"].includes(access.role)) {
    return { ok: false, message: "Your role cannot save suppliers." };
  }

  const { error } = await auth.supabase.from("shop_suppliers").insert({
    organization_id: organizationId,
    name,
    phone: input.phone?.trim() || null,
    whatsapp: input.whatsapp?.trim() || input.phone?.trim() || null,
    email: input.email?.trim().toLowerCase() || null,
    supplies_what: input.suppliesWhat?.trim() || null,
    usual_price: input.usualPrice == null || Number.isNaN(Number(input.usualPrice)) ? null : Number(input.usualPrice),
    lead_time_days: Math.min(90, Math.max(0, Number(input.leadTimeDays ?? 3) || 3)),
    kind: input.kind ?? "finished_goods",
  });
  if (error) {
    return { ok: false, message: error.code === "42P01" || error.code === "PGRST205"
      ? "My suppliers needs the latest database update."
      : "XiAV could not save that supplier." };
  }
  return { ok: true, message: "Supplier saved: " + name + "." };
}

export async function linkProductSupplier(input: {
  productId: string;
  supplierId: string;
  reorderLevel: number;
  reorderQuantity: number;
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(input.productId) || !UUID_PATTERN.test(input.supplierId)) {
    return { ok: false, message: "Choose a product and a supplier." };
  }
  const { data: product } = await auth.supabase
    .from("products")
    .select("id,organization_id,name")
    .eq("id", input.productId)
    .maybeSingle();
  if (!product) return { ok: false, message: "That product could not be found." };
  const access = await membershipRole(auth.supabase, product.organization_id, auth.userId);
  if (!access || !["owner", "admin", "manager"].includes(access.role)) {
    return { ok: false, message: "Only owners, admins or managers can link suppliers." };
  }

  const { error: productError } = await auth.supabase.from("products").update({
    preferred_supplier_id: input.supplierId,
    reorder_level: Math.max(0, Number(input.reorderLevel) || 0),
    reorder_quantity: Math.max(0, Number(input.reorderQuantity) || 0),
  }).eq("id", product.id);

  if (productError) return { ok: false, message: "XiAV could not save the reorder settings." };

  await auth.supabase.from("product_suppliers").upsert({
    organization_id: product.organization_id,
    product_id: product.id,
    supplier_id: input.supplierId,
    rank: 1,
  });

  return { ok: true, message: product.name + " will reorder from this supplier." };
}

export async function saveDeliveryRider(input: {
  organizationId: string;
  name: string;
  phone: string;
  areaLandmark?: string;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(input.organizationId) || input.name.trim().length < 1 || input.phone.trim().length < 8) {
    return { ok: false, message: "Enter the rider name and phone." };
  }
  const access = await membershipRole(auth.supabase, input.organizationId, auth.userId);
  if (!access || !["owner", "admin", "manager", "staff"].includes(access.role)) {
    return { ok: false, message: "Your role cannot save riders." };
  }
  const { error } = await auth.supabase.from("delivery_riders").insert({
    organization_id: input.organizationId,
    name: input.name.trim(),
    phone: input.phone.trim(),
    area_landmark: input.areaLandmark?.trim() || null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
  });
  if (error) {
    return { ok: false, message: error.code === "42P01" || error.code === "PGRST205"
      ? "My delivery riders needs the latest database update."
      : "XiAV could not save that rider." };
  }
  return { ok: true, message: "Rider saved: " + input.name.trim() + "." };
}

export async function saveShopPickupLocation(input: {
  organizationId: string;
  landmark: string;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  const access = await membershipRole(auth.supabase, input.organizationId, auth.userId);
  if (!access || !["owner", "admin", "manager"].includes(access.role)) {
    return { ok: false, message: "Only owners, admins or managers can save the shop location." };
  }
  const point = asLatLng(input.latitude, input.longitude);
  const { error } = await auth.supabase.from("organizations").update({
    pickup_landmark: input.landmark.trim() || null,
    pickup_latitude: point?.latitude ?? null,
    pickup_longitude: point?.longitude ?? null,
  }).eq("id", input.organizationId);
  if (error) return { ok: false, message: "XiAV could not save the shop pickup location." };
  return { ok: true, message: "Shop pickup location saved." };
}

export async function prepareDeliveryJob(input: {
  orderId: string;
  dropoffLandmark: string;
  pickupLandmark?: string;
  customerPhone?: string;
  dropoffLatitude?: number | null;
  dropoffLongitude?: number | null;
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(input.orderId)) return { ok: false, message: "Choose a valid order." };

  const { data: order } = await auth.supabase
    .from("orders")
    .select("id,organization_id,order_number,status,customer_id,customer_phone_snapshot")
    .eq("id", input.orderId)
    .maybeSingle();
  if (!order) return { ok: false, message: "That order could not be found." };
  if (!["confirmed", "processing", "fulfilled"].includes(order.status)) {
    return { ok: false, message: "Confirm the sale before sending a rider." };
  }

  const { data: riders } = await auth.supabase
    .from("delivery_riders")
    .select("id,name,phone,area_landmark,latitude,longitude,is_active")
    .eq("organization_id", order.organization_id)
    .eq("is_active", true);

  const suggestion = suggestRider({
    riders: ((riders ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      phone: String(row.phone),
      areaLandmark: typeof row.area_landmark === "string" ? row.area_landmark : null,
      latitude: row.latitude == null ? null : Number(row.latitude),
      longitude: row.longitude == null ? null : Number(row.longitude),
      isActive: row.is_active !== false,
    } satisfies RiderChoice)),
    dropoffLandmark: input.dropoffLandmark,
    dropoffLatitude: input.dropoffLatitude,
    dropoffLongitude: input.dropoffLongitude,
  });

  if (!suggestion) {
    return { ok: false, message: "Save a rider in My delivery riders first." };
  }

  const { data: items } = await auth.supabase
    .from("order_items")
    .select("quantity")
    .eq("order_id", order.id);
  const itemCount = (items ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);

  let customerPhone = input.customerPhone?.trim() || order.customer_phone_snapshot || "";
  if (!customerPhone && order.customer_id) {
    const { data: customer } = await auth.supabase.from("customers").select("phone").eq("id", order.customer_id).maybeSingle();
    customerPhone = customer?.phone ?? "";
  }

  const { data: shop } = await auth.supabase
    .from("organizations")
    .select("pickup_landmark,pickup_latitude,pickup_longitude")
    .eq("id", order.organization_id)
    .maybeSingle();
  const pickup = asLatLng(shop?.pickup_latitude, shop?.pickup_longitude);
  const dropoff = asLatLng(input.dropoffLatitude, input.dropoffLongitude);
  const riderBase = asLatLng(suggestion.rider.latitude, suggestion.rider.longitude);

  const token = newPublicToken();
  const { error } = await auth.supabase.from("delivery_jobs").insert({
    organization_id: order.organization_id,
    order_id: order.id,
    rider_id: suggestion.rider.id,
    public_token: token,
    status: "waiting_for_rider",
    pickup_landmark: input.pickupLandmark?.trim() || shop?.pickup_landmark || "Shop",
    dropoff_landmark: input.dropoffLandmark.trim(),
    customer_phone: customerPhone || null,
    item_count: itemCount,
    suggested_reason: suggestion.reason,
    pickup_latitude: pickup?.latitude ?? null,
    pickup_longitude: pickup?.longitude ?? null,
    dropoff_latitude: dropoff?.latitude ?? null,
    dropoff_longitude: dropoff?.longitude ?? null,
    rider_latitude: riderBase?.latitude ?? null,
    rider_longitude: riderBase?.longitude ?? null,
  });
  if (error) {
    return { ok: false, message: "XiAV could not prepare that delivery job." };
  }

  await auth.supabase.from("orders").update({
    needs_delivery: true,
    dropoff_landmark: input.dropoffLandmark.trim(),
    dropoff_latitude: dropoff?.latitude ?? null,
    dropoff_longitude: dropoff?.longitude ?? null,
    customer_phone_snapshot: customerPhone || null,
  }).eq("id", order.id);

  const publicUrl = siteOrigin() + "/delivery/" + token;
  const whatsappUrl = whatsappClickToChat(
    suggestion.rider.phone,
    "XiAV delivery job for " + order.order_number + ". Open this link: " + publicUrl,
  );

  await auth.supabase.from("shop_activity").insert({
    organization_id: order.organization_id,
    kind: "xiav_did",
    title: "Rider suggested",
    detail: suggestion.rider.name + " · " + suggestion.reason,
    href: "/dashboard/orders",
    resource_type: "order",
    resource_id: order.id,
  });

  return {
    ok: true,
    message: "Delivery job ready for " + suggestion.rider.name + ". Share the WhatsApp link with the rider.",
    whatsappUrl,
    publicUrl,
  };
}

export async function receiveSupplyOrder(purchaseOrderId: string): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(purchaseOrderId)) return { ok: false, message: "Choose a valid supply order." };
  const { data, error } = await auth.supabase.rpc("receive_purchase_order", {
    p_purchase_order_id: purchaseOrderId,
  });
  if (error || !data) {
    return { ok: false, message: error?.message || "XiAV could not mark those goods as received." };
  }
  return { ok: true, message: "Goods received. Stock went up and money out was recorded." };
}

export async function sendReceiptEmail(orderId: string): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  const { data: order } = await auth.supabase
    .from("orders")
    .select("id,organization_id,receipt_token,receipt_number,customer_email_snapshot,customer_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!order?.receipt_token) return { ok: false, message: "Confirm the sale first so a receipt can be made." };

  let email = order.customer_email_snapshot as string | null;
  if (!email && order.customer_id) {
    const { data: customer } = await auth.supabase.from("customers").select("email").eq("id", order.customer_id).maybeSingle();
    email = customer?.email ?? null;
  }
  if (!email) return { ok: false, message: "This customer has no email. Share the receipt on WhatsApp instead." };

  const url = siteOrigin() + "/receipt/" + order.receipt_token;
  const sent = await sendResendEmail({
    to: email,
    subject: "Your receipt " + (order.receipt_number ?? ""),
    text: "Here is your receipt from the shop:\n" + url,
  });
  return { ok: sent.ok, message: sent.message, publicUrl: url };
}

export async function preparePhotoListing(input: {
  organizationId: string;
  instruction: string;
  imagePath?: string;
  imageHash?: string;
}): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(input.organizationId)) return { ok: false, message: "Choose your business first." };
  const locale = await getRequestLocale();
  const draft = parseListingInstruction(input.instruction, locale);
  if (!draft) {
    return { ok: false, message: "Say the product name and price, for example: post these shoes at 45,000." };
  }

  const access = await membershipRole(auth.supabase, input.organizationId, auth.userId);
  if (!access || !["owner", "admin", "manager"].includes(access.role)) {
    return { ok: false, message: "Only owners, admins or managers can post products." };
  }

  const { data: store } = await auth.supabase
    .from("storefront_settings")
    .select("store_slug,is_published")
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  const shopUrl = store?.store_slug
    ? siteOrigin() + "/store/" + store.store_slug
    : siteOrigin();
  const adCaption = buildAdCaption({
    name: draft.name,
    price: draft.sellingPrice,
    currency: resolveCurrency(access.workspace?.default_currency),
    shopUrl,
    locale,
  });

  const approval = await createApprovalRequest({
    organizationId: input.organizationId,
    actionType: "publish_listing",
    title: "OK, post " + draft.name,
    explanation: "XiAV drafted " + draft.name + " at " + draft.sellingPrice.toLocaleString("en-UG") +
      ". Tap OK, post it to put it in My shop and keep the advert caption.",
    payload: {
      name: draft.name,
      sku: draft.sku,
      sellingPrice: draft.sellingPrice,
      description: draft.description,
      unit: draft.unit,
      imagePath: input.imagePath ?? "",
      imageHash: input.imageHash ?? "",
      adCaption,
      shopUrl,
    },
  });

  return {
    ok: approval.ok,
    message: approval.ok
      ? "Waiting for your OK. Tap OK, post it when the listing looks right."
      : approval.message,
    approvalId: approval.approvalId,
    adCaption,
    shareUrl: shopUrl,
  };
}

export async function executePublishListing(input: {
  organizationId: string;
  payload: Record<string, unknown>;
}): Promise<LoopResult> {
  const name = String(input.payload.name ?? "").trim();
  const sku = String(input.payload.sku ?? "").trim();
  const sellingPrice = Number(input.payload.sellingPrice);
  const created = await createProductWithApproval({
    organizationId: input.organizationId,
    sku,
    name,
    sellingPrice,
    unit: String(input.payload.unit ?? "piece"),
    category: "",
    reorderLevel: 0,
    initialQuantity: 0,
  });
  if (!created.ok || !created.productId) return { ok: false, message: created.message };

  const auth = await requireUser();
  if (auth.ok) {
    await auth.supabase.from("products").update({
      description: String(input.payload.description ?? "").slice(0, 2000) || null,
    }).eq("id", created.productId);

    const imagePath = String(input.payload.imagePath ?? "");
    const imageHash = String(input.payload.imageHash ?? "");
    if (imagePath && imageHash) {
      await updateProductPhotoWithApproval({
        productId: created.productId,
        imagePath,
        imageHash,
      });
    }

    const caption = String(input.payload.adCaption ?? "");
    if (caption) {
      const { data: claims } = await auth.supabase.auth.getClaims();
      const userId = claims?.claims?.sub;
      const locale = await getRequestLocale();
      if (typeof userId === "string") {
        await auth.supabase.from("marketing_campaigns").insert({
          organization_id: input.organizationId,
          product_id: created.productId,
          product_name_snapshot: name,
          title: "Advert for " + name,
          platform: "WhatsApp Status",
          goal: "Announce a new product",
          tone: "Friendly and conversational",
          language: locale === "lg" ? "Luganda" : locale === "sw" ? "Swahili" : "English",
          draft_content: caption,
          created_by: userId,
          updated_by: userId,
        });
      }
    }

    await recordAuditEvent({
      supabase: auth.supabase,
      organizationId: input.organizationId,
      actorId: auth.userId,
      eventType: "listing.published",
      resourceType: "product",
      resourceId: created.productId,
      details: { name },
    });
  }

  return {
    ok: true,
    message: name + " is posted for customers. Share the advert on WhatsApp when you are ready.",
    adCaption: String(input.payload.adCaption ?? ""),
    shareUrl: String(input.payload.shopUrl ?? ""),
  };
}

export async function executeSendPurchaseOrder(purchaseOrderId: string): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  const { data, error } = await auth.supabase.rpc("send_approved_purchase_order", {
    p_purchase_order_id: purchaseOrderId,
  });
  if (error || !data) {
    return { ok: false, message: error?.message || "XiAV could not send that supply order." };
  }
  const result = data as { public_token?: string; po_number?: string };
  const { data: po } = await auth.supabase
    .from("purchase_orders")
    .select("supplier_id,product_name_snapshot,quantity,unit_snapshot")
    .eq("id", purchaseOrderId)
    .maybeSingle();
  const { data: supplier } = po?.supplier_id
    ? await auth.supabase.from("shop_suppliers").select("name,whatsapp,phone,email").eq("id", po.supplier_id).maybeSingle()
    : { data: null };

  const publicUrl = result.public_token ? siteOrigin() + "/supply/" + result.public_token : "";
  if (supplier?.email && publicUrl) {
    await sendResendEmail({
      to: supplier.email,
      subject: "Supply order " + (result.po_number ?? ""),
      text: "Please accept or decline this supply order:\n" + publicUrl,
    });
  }

  return {
    ok: true,
    message: "Supply order sent. Share the WhatsApp link with the supplier.",
    publicUrl,
    whatsappUrl: whatsappClickToChat(
      supplier?.whatsapp || supplier?.phone,
      "XiAV supply order " + (result.po_number ?? "") + ". Open this link to accept or decline: " + publicUrl,
    ),
  };
}

export async function saveBuyerConfirmDays(organizationId: string, days: number): Promise<LoopResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  const access = await membershipRole(auth.supabase, organizationId, auth.userId);
  if (!access || !["owner", "admin", "manager"].includes(access.role)) {
    return { ok: false, message: "Only owners, admins or managers can change this." };
  }
  const value = Math.min(30, Math.max(1, Math.round(days) || 3));
  const { error } = await auth.supabase.from("organizations").update({ buyer_confirm_days: value }).eq("id", organizationId);
  if (error) return { ok: false, message: "XiAV could not save the waiting days." };
  return { ok: true, message: "XiAV will wait " + value + " days after delivery before closing an order the buyer did not confirm." };
}
