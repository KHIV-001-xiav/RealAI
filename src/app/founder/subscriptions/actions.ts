"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function redirectStatus(status: string): never {
  redirect("/founder/subscriptions?result=" + encodeURIComponent(status));
}

export async function issueSubscriptionInvoiceAction(formData: FormData): Promise<void> {
  const founder = await requireFounder();
  const requestId = field(formData, "requestId");
  const customAmountRaw = field(formData, "amountUGX");
  const requestedCycle = field(formData, "billingCycle");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) redirectStatus("invalid-request");

  const admin = createPlatformAdminClient();
  const { data: request, error: requestError } = await admin
    .from("organization_subscription_requests")
    .select("id,organization_id,plan_id,request_type,billing_cycle,status")
    .eq("id", requestId)
    .maybeSingle();

  if (requestError || !request || request.request_type !== "subscription"
      || !["pending","in_review"].includes(request.status)) redirectStatus("request-not-invoiceable");

  const billingCycle = request.billing_cycle ?? requestedCycle;
  if (billingCycle !== "monthly" && billingCycle !== "annual") redirectStatus("request-not-invoiceable");
  if (request.plan_id !== "enterprise" && request.billing_cycle !== billingCycle) {
    redirectStatus("request-not-invoiceable");
  }

  const { data: existingInvoice } = await admin
    .from("subscription_invoices")
    .select("id,invoice_number,status")
    .eq("subscription_request_id", request.id)
    .neq("status", "void")
    .limit(1)
    .maybeSingle();
  if (existingInvoice) redirectStatus("invoice-exists");

  const { data: plan, error: planError } = await admin
    .from("xiav_plan_catalog")
    .select("monthly_price_ugx,annual_price_ugx")
    .eq("plan_id", request.plan_id)
    .maybeSingle();

  if (planError || !plan) redirectStatus("plan-not-found");

  const catalogAmount = billingCycle === "annual"
    ? plan.annual_price_ugx
    : plan.monthly_price_ugx;
  const customAmount = Number(customAmountRaw);
  const amountUGX = request.plan_id === "enterprise" ? customAmount : Number(catalogAmount);

  if (!Number.isSafeInteger(amountUGX) || amountUGX <= 0) {
    redirectStatus("invalid-invoice-amount");
  }
  if (request.plan_id !== "enterprise" && amountUGX !== Number(catalogAmount)) {
    redirectStatus("price-mismatch");
  }

  const dueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const invoiceNumber = "XIAV-" + new Date().getUTCFullYear() + "-" + randomUUID().slice(0, 8).toUpperCase();

  const { error: invoiceError } = await admin.from("subscription_invoices").insert({
    organization_id: request.organization_id,
    subscription_request_id: request.id,
    invoice_number: invoiceNumber,
    plan_id: request.plan_id,
    billing_cycle: billingCycle,
    amount_ugx: amountUGX,
    currency: "UGX",
    status: "issued",
    due_at: dueAt,
  });

  if (invoiceError) {
    console.error("[XiAV subscription invoice issue failed]", invoiceError.code ?? "DatabaseError");
    redirectStatus("invoice-create-failed");
  }

  await admin.from("organization_subscription_requests").update({
    status: "in_review",
    reviewed_by: founder.userId,
    reviewed_at: new Date().toISOString(),
  }).eq("id", request.id);

  revalidatePath("/founder/subscriptions");
  revalidatePath("/dashboard/plans");
  redirectStatus("invoice-issued");
}

export async function activateProTrialAction(formData: FormData): Promise<void> {
  const founder = await requireFounder();
  const requestId = field(formData, "requestId");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) redirectStatus("invalid-request");

  const admin = createPlatformAdminClient();
  const { error } = await admin.rpc("activate_xiav_trial", {
    p_request_id: requestId,
    p_verified_by: founder.userId,
  });
  if (error) {
    console.error("[XiAV Pro trial activation failed]", error.code ?? "DatabaseError");
    redirectStatus("trial-activation-failed");
  }

  revalidatePath("/founder/subscriptions");
  revalidatePath("/dashboard/plans");
  redirectStatus("trial-activated");
}

export async function verifySubscriptionPaymentAction(formData: FormData): Promise<void> {
  const founder = await requireFounder();
  const invoiceId = field(formData, "invoiceId");
  const provider = field(formData, "paymentProvider");
  const reference = field(formData, "paymentReference");
  const confirmation = field(formData, "confirmManualPayment");

  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)
      || !["pesapal","flutterwave","bank","mobile_money","cash","other"].includes(provider)
      || reference.length < 2 || reference.length > 160
      || confirmation !== "yes") {
    redirectStatus("payment-verification-input-invalid");
  }

  const admin = createPlatformAdminClient();
  const { error } = await admin.rpc("activate_xiav_subscription_from_invoice", {
    p_invoice_id: invoiceId,
    p_payment_provider: provider,
    p_payment_reference: reference,
    p_verified_by: founder.userId,
  });

  if (error) {
    console.error("[XiAV subscription payment verification failed]", error.code ?? "DatabaseError");
    redirectStatus("payment-verification-failed");
  }

  revalidatePath("/founder/subscriptions");
  revalidatePath("/dashboard/plans");
  redirectStatus("subscription-activated");
}
