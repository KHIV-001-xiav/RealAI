"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { recordAuditEvent } from "@/lib/audit";
import type { AgentReply } from "@/app/dashboard/agent-actions";
import { afterOrderConfirmed } from "@/lib/loop/after-confirm";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
    supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("organizations")
      .select("is_archived")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);
  if (!membership || workspace?.is_archived !== false) return null;
  return membership.role as string;
}

export async function updateCustomerRecord(input: {
  customerId: string;
  name: string;
  businessName?: string;
  phone?: string;
  email?: string;
  notes?: string;
  isActive?: boolean;
}): Promise<AgentReply> {
  const auth = await requireUser();
  if (!auth.ok) return auth;

  const customerId = input.customerId?.trim() ?? "";
  const name = input.name?.trim() ?? "";
  const businessName = input.businessName?.trim() ?? "";
  const phone = input.phone?.trim() ?? "";
  const email = input.email?.trim().toLowerCase() ?? "";
  const notes = input.notes?.trim() ?? "";

  if (!UUID_PATTERN.test(customerId) || name.length < 1 || name.length > 160) {
    return { ok: false, message: "Enter a valid customer name before saving." };
  }
  if (businessName.length > 160 || phone.length > 40 || email.length > 254 || notes.length > 4000) {
    return { ok: false, message: "One of the customer details is too long." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "That email address doesn't look valid." };
  }

  const { data: customer, error: customerError } = await auth.supabase
    .from("customers")
    .select("id,organization_id,name")
    .eq("id", customerId)
    .maybeSingle();

  if (customerError || !customer) {
    return { ok: false, message: "That customer could not be found in your workspaces." };
  }

  const role = await membershipRole(auth.supabase, customer.organization_id, auth.userId);
  if (!role || !["owner", "admin", "manager", "staff"].includes(role)) {
    return { ok: false, message: "Your workspace role does not allow customer updates." };
  }

  const { data: updated, error } = await auth.supabase
    .from("customers")
    .update({
      name,
      business_name: businessName || null,
      phone: phone || null,
      email: email || null,
      notes: notes || null,
      is_active: input.isActive !== false,
    })
    .eq("id", customerId)
    .eq("organization_id", customer.organization_id)
    .select("id,name")
    .single();

  if (error || !updated) {
    return { ok: false, message: "XiAV could not save those customer changes." };
  }

  await recordAuditEvent({
    supabase: auth.supabase,
    organizationId: customer.organization_id,
    actorId: auth.userId,
    eventType: "customer.updated",
    resourceType: "customer",
    resourceId: updated.id,
    details: { name: updated.name },
  });

  return { ok: true, message: "Customer updated: " + updated.name + "." };
}

export async function updateProductRecord(input: {
  productId: string;
  name: string;
  sku: string;
  category?: string;
  unit: string;
  costPrice?: number | null;
  sellingPrice: number;
  reorderLevel: number;
}): Promise<AgentReply> {
  const auth = await requireUser();
  if (!auth.ok) return auth;

  const productId = input.productId?.trim() ?? "";
  const name = input.name?.trim() ?? "";
  const sku = input.sku?.trim() ?? "";
  const category = input.category?.trim() ?? "";
  const unit = input.unit?.trim() || "unit";
  const sellingPrice = Number(input.sellingPrice);
  const costPrice = input.costPrice == null ? null : Number(input.costPrice);
  const reorderLevel = Number(input.reorderLevel);

  if (!UUID_PATTERN.test(productId) || !name || name.length > 180 || !sku || sku.length > 80) {
    return { ok: false, message: "Enter a product name and SKU before saving." };
  }
  if (category.length > 100 || unit.length > 24) {
    return { ok: false, message: "Category or unit is too long." };
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0 ||
      (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
      !Number.isFinite(reorderLevel) || reorderLevel < 0) {
    return { ok: false, message: "Prices and reorder level must be valid non-negative numbers." };
  }

  const { data: product, error: productError } = await auth.supabase
    .from("products")
    .select("id,organization_id,name")
    .eq("id", productId)
    .maybeSingle();

  if (productError || !product) {
    return { ok: false, message: "That product could not be found in your workspaces." };
  }

  const role = await membershipRole(auth.supabase, product.organization_id, auth.userId);
  if (!role || !["owner", "admin", "manager"].includes(role)) {
    return { ok: false, message: "Only workspace owners, admins or managers can edit products." };
  }

  const { data: updated, error } = await auth.supabase
    .from("products")
    .update({
      name,
      sku,
      category: category || null,
      unit,
      cost_price: costPrice,
      selling_price: sellingPrice,
      reorder_level: reorderLevel,
    })
    .eq("id", productId)
    .eq("organization_id", product.organization_id)
    .select("id,name")
    .single();

  if (error || !updated) {
    const message = error?.message?.toLowerCase() ?? "";
    return {
      ok: false,
      message: message.includes("duplicate") || message.includes("unique")
        ? "That SKU is already in use in this workspace."
        : "XiAV could not save those product changes.",
    };
  }

  await recordAuditEvent({
    supabase: auth.supabase,
    organizationId: product.organization_id,
    actorId: auth.userId,
    eventType: "product.updated",
    resourceType: "product",
    resourceId: updated.id,
    details: { name: updated.name, sku },
  });

  return { ok: true, message: "Product updated: " + updated.name + "." };
}

async function runOrderRpc(
  rpc: "confirm_order" | "fulfill_order" | "cancel_order",
  orderId: string,
): Promise<AgentReply> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(orderId)) {
    return { ok: false, message: "Choose a valid order." };
  }

  const { data: order, error: orderError } = await auth.supabase
    .from("orders")
    .select("id,organization_id,order_number,status")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError || !order) {
    return { ok: false, message: "That order could not be found in your workspaces." };
  }

  const { data, error } = await auth.supabase.rpc(rpc, { p_order_id: orderId });
  if (error || !data || typeof data !== "object") {
    const message = error?.message ?? "";
    if (message.toLowerCase().includes("not enough stock")) {
      return { ok: false, message };
    }
    if (message.toLowerCase().includes("migration") || error?.code === "PGRST202") {
      return { ok: false, message: "Order confirmation needs the latest database update. Ask the founder to apply the new XiAV migrations." };
    }
    return { ok: false, message: message || "XiAV could not update that order. No stock change was confirmed." };
  }

  const result = data as {
    order_number?: string;
    status?: string;
    stock_updated?: boolean;
    stock_restored?: boolean;
    already_confirmed?: boolean;
  };

  // The database RPC returns this flag after locking the order row and seeing
  // that another request already confirmed it. Do not repeat audit, receipt,
  // low-stock or purchase-order side effects for an idempotent retry.
  if (rpc === "confirm_order" && result.already_confirmed) {
    return {
      ok: true,
      message: "Order " + (result.order_number ?? order.order_number) + " was already confirmed. Stock was not deducted again.",
    };
  }

  await recordAuditEvent({
    supabase: auth.supabase,
    organizationId: order.organization_id,
    actorId: auth.userId,
    eventType: "order." + rpc.replace("_order", ""),
    resourceType: "order",
    resourceId: order.id,
    details: { order_number: result.order_number ?? order.order_number, status: result.status },
  });

  if (rpc === "confirm_order") {
    const auth = await requireUser();
    let extra = "";
    if (auth.ok) {
      const links = await afterOrderConfirmed({
        supabase: auth.supabase,
        organizationId: order.organization_id,
        orderId: order.id,
      });
      if (links.receiptNumber) {
        extra = " Receipt " + links.receiptNumber + " is ready to share.";
      }
    }
    return {
      ok: true,
      message: "Order " + (result.order_number ?? order.order_number) + " is confirmed. Stock has been reduced to match the sold quantities." + extra,
    };
  }
  if (rpc === "fulfill_order") {
    return {
      ok: true,
      message: "Order " + (result.order_number ?? order.order_number) + " is marked fulfilled.",
    };
  }
  return {
    ok: true,
    message: result.stock_restored
      ? "Order " + (result.order_number ?? order.order_number) + " was cancelled and the sold stock was restored."
      : "Order " + (result.order_number ?? order.order_number) + " was cancelled.",
  };
}

export async function confirmOrderRecord(orderId: string): Promise<AgentReply> {
  return runOrderRpc("confirm_order", orderId);
}

export async function fulfillOrderRecord(orderId: string): Promise<AgentReply> {
  return runOrderRpc("fulfill_order", orderId);
}

export async function cancelOrderRecord(orderId: string): Promise<AgentReply> {
  return runOrderRpc("cancel_order", orderId);
}


export async function recordOrderCashMovement(input: {
  orderId: string;
  movement: "payment" | "refund";
  amount: number;
  paymentMethod: "cash" | "mobile_money" | "bank_transfer" | "card" | "other";
  paymentReference?: string;
  requestKey: string;
}): Promise<AgentReply> {
  const auth = await requireUser();
  if (!auth.ok) return auth;

  const orderId = typeof input?.orderId === "string" ? input.orderId.trim() : "";
  const requestKey = typeof input?.requestKey === "string" ? input.requestKey.trim() : "";
  const paymentReference = typeof input?.paymentReference === "string"
    ? input.paymentReference.trim()
    : "";
  const amount = Number(input?.amount);
  const movement = input?.movement;
  const paymentMethod = input?.paymentMethod;

  if (!UUID_PATTERN.test(orderId) || !UUID_PATTERN.test(requestKey)) {
    return { ok: false, message: "XiAV could not identify this order movement. Refresh and try again." };
  }
  if (movement !== "payment" && movement !== "refund") {
    return { ok: false, message: "Choose a payment received or a refund paid." };
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999_999_999_999.99 || Math.round(amount * 100) !== amount * 100) {
    return { ok: false, message: "Enter a positive amount with no more than two decimal places." };
  }
  if (!["cash", "mobile_money", "bank_transfer", "card", "other"].includes(paymentMethod)) {
    return { ok: false, message: "Choose a valid payment method." };
  }
  if (paymentReference.length > 120) {
    return { ok: false, message: "The transaction reference must be 120 characters or fewer." };
  }
  if (["mobile_money", "bank_transfer"].includes(paymentMethod) && !paymentReference) {
    return { ok: false, message: "Enter the mobile-money or bank transaction reference." };
  }

  const { data: order } = await auth.supabase
    .from("orders")
    .select("id,order_number")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) {
    return { ok: false, message: "That order could not be found in your workspaces." };
  }

  const { data, error } = await auth.supabase.rpc("record_order_cash_movement", {
    p_order_id: orderId,
    p_movement: movement,
    p_amount: amount,
    p_payment_method: paymentMethod,
    p_payment_reference: paymentReference || null,
    p_request_key: requestKey,
  });

  if (error || !data || typeof data !== "object") {
    const message = typeof error?.message === "string" &&
      /greater than the outstanding|greater than the amount still received|pending or under review|transaction reference|already recorded in this business|confirmed order|permission|request key|two decimal places/i.test(error.message)
      ? error.message
      : "XiAV could not safely record this payment movement. No money status was assumed.";
    return { ok: false, message };
  }

  const result = data as {
    payment_status?: string;
    outstanding_amount?: number | string;
    refundable_amount?: number | string;
    idempotent?: boolean;
    currency?: string;
  };
  const balance = movement === "payment"
    ? Number(result.outstanding_amount ?? 0)
    : Number(result.refundable_amount ?? 0);
  const currency = typeof result.currency === "string" ? result.currency.trim() : "UGX";
  const amountLabel = new Intl.NumberFormat("en-UG", {
    maximumFractionDigits: 2,
  }).format(amount);
  const balanceLabel = new Intl.NumberFormat("en-UG", {
    maximumFractionDigits: 2,
  }).format(balance);
  const movementLabel = movement === "payment" ? "Payment received" : "Refund recorded";
  const statusLabel = String(result.payment_status ?? "updated").replaceAll("_", " ");

  return {
    ok: true,
    message: (result.idempotent ? "This entry was already recorded. " : "") +
      movementLabel + " for " + order.order_number + ": " + currency + " " + amountLabel +
      ". " + (movement === "payment" ? "Remaining balance: " : "Still refundable: ") +
      currency + " " + balanceLabel + ". Payment status: " + statusLabel + ".",
  };
}

export async function recordOrderPaymentStatus(
  orderId: string,
  paymentStatus: "unpaid" | "partially_paid" | "paid" | "refunded" | "under_review",
): Promise<AgentReply> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!UUID_PATTERN.test(orderId)) {
    return { ok: false, message: "Choose a valid order." };
  }

  const { data: order } = await auth.supabase
    .from("orders")
    .select("id,organization_id,order_number")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) {
    return { ok: false, message: "That order could not be found in your workspaces." };
  }

  const { data, error } = await auth.supabase.rpc("record_order_payment", {
    p_order_id: orderId,
    p_payment_status: paymentStatus,
  });

  if (error || !data) {
    const knownPaymentProblem = typeof error?.message === "string" &&
      /Only a full payment|Partial payments and refunds|partial-payment or refund|provider payment|receipt or provider payment|reset it to unpaid|confirmed order with a positive total|existing receipt does not match|cancelled order/i.test(error.message);
    return {
      ok: false,
      message: error?.code === "PGRST202"
        ? "Payment recording needs the latest database update. Refresh XiAV and try again."
        : knownPaymentProblem
          ? error.message
          : "XiAV could not safely record that payment. No receipt was added.",
    };
  }

  await recordAuditEvent({
    supabase: auth.supabase,
    organizationId: order.organization_id,
    actorId: auth.userId,
    eventType: "order.payment_status",
    resourceType: "order",
    resourceId: order.id,
    details: { payment_status: paymentStatus },
  });

  const receiptSource = typeof data === "object" && data !== null && "receipt_source" in data
    ? String((data as { receipt_source?: unknown }).receipt_source ?? "")
    : "";
  return {
    ok: true,
    message: paymentStatus === "paid"
      ? receiptSource === "provider_verified"
        ? "A provider-verified receipt for " + order.order_number + " is already in the cash book. No second receipt was added."
        : "Full payment for " + order.order_number + " is recorded as received based on your business confirmation. XiAV did not collect or independently verify an offline payment."
      : "Payment status for " + order.order_number + " is now " + paymentStatus.replace("_", " ") + ".",
  };
}
