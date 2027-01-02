"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createFlutterwaveCheckout } from "@/lib/payments/flutterwave";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { createClient } from "@/lib/supabase/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function plansResult(result: string): never {
  redirect("/dashboard/plans?payment=" + encodeURIComponent(result));
}

export async function startXiAVSubscriptionPaymentAction(formData: FormData): Promise<void> {
  const invoiceId = field(formData, "invoiceId");
  if (!UUID_PATTERN.test(invoiceId)) plansResult("invalid-invoice");

  const secretKey = process.env.XIAV_FLUTTERWAVE_SECRET_KEY?.trim() ?? "";
  const webhookHash = process.env.XIAV_FLUTTERWAVE_WEBHOOK_HASH?.trim() ?? "";
  if (!secretKey || !webhookHash) plansResult("not-configured");

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  const email = claimsData?.claims?.email;
  if (claimsError || typeof userId !== "string") redirect("/login");
  if (typeof email !== "string" || !email.includes("@")) plansResult("email-required");

  const { data: invoice, error: invoiceError } = await supabase
    .from("subscription_invoices")
    .select("id,organization_id,invoice_number,plan_id,billing_cycle,amount_ugx,currency,status")
    .eq("id", invoiceId)
    .maybeSingle();

  if (invoiceError || !invoice || !["issued","overdue"].includes(invoice.status)) {
    plansResult("invoice-unavailable");
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", invoice.organization_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership || !["owner","admin"].includes(membership.role)) {
    plansResult("not-authorised");
  }

  const amount = Number(invoice.amount_ugx);
  if (!Number.isSafeInteger(amount) || amount <= 0 || invoice.currency !== "UGX") {
    plansResult("invoice-unavailable");
  }

  const [{ data: profile }, { data: organization }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("organizations").select("name").eq("id", invoice.organization_id).maybeSingle(),
  ]);
  const customerName = (profile?.display_name || organization?.name || "XiAV customer").slice(0, 120);

  const admin = createPlatformAdminClient();
  const { data: reviewAttempt, error: reviewError } = await admin
    .from("xiav_subscription_payment_attempts")
    .select("id")
    .eq("invoice_id", invoice.id)
    .eq("status", "under_review")
    .limit(1)
    .maybeSingle();
  if (reviewError) plansResult("checkout-unavailable");
  if (reviewAttempt) plansResult("payment-review");

  const { data: existingAttempt, error: existingError } = await admin
    .from("xiav_subscription_payment_attempts")
    .select("id,checkout_url,status")
    .eq("invoice_id", invoice.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existingError) plansResult("checkout-unavailable");
  if (existingAttempt?.checkout_url) redirect(existingAttempt.checkout_url);
  if (existingAttempt) {
    await admin.from("xiav_subscription_payment_attempts")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("id", existingAttempt.id)
      .eq("status", "pending");
  }

  const merchantReference = "XIAVSUB-" + randomUUID().replace(/-/g, "");
  const { data: attempt, error: insertError } = await admin
    .from("xiav_subscription_payment_attempts")
    .insert({
      invoice_id: invoice.id,
      organization_id: invoice.organization_id,
      provider: "flutterwave",
      merchant_reference: merchantReference,
      amount_ugx: amount,
      currency: "UGX",
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !attempt) {
    console.error("[XiAV subscription checkout attempt failed]", insertError?.code ?? "DatabaseError");
    plansResult("checkout-unavailable");
  }

  let checkoutUrl: string;
  try {
    const baseUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business");
    if (baseUrl.protocol !== "https:") throw new Error("The XiAV site URL must use HTTPS.");
    const redirectUrl = new URL("/api/subscriptions/flutterwave/callback", baseUrl).toString();

    checkoutUrl = await createFlutterwaveCheckout({
      secretKey,
      merchantReference,
      amount,
      currency: "UGX",
      redirectUrl,
      customerName,
      customerPhone: "",
      customerEmail: email,
      description: "XiAV " + invoice.plan_id + " " + invoice.billing_cycle +
        " subscription · " + invoice.invoice_number,
    });

    const { error: updateError } = await admin
      .from("xiav_subscription_payment_attempts")
      .update({ checkout_url: checkoutUrl, updated_at: new Date().toISOString() })
      .eq("id", attempt.id);

    if (updateError) throw new Error("XiAV could not store the hosted payment link.");
  } catch {
    await admin.from("xiav_subscription_payment_attempts")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("id", attempt.id)
      .eq("status", "pending");
    plansResult("checkout-failed");
  }

  revalidatePath("/dashboard/plans");
  redirect(checkoutUrl);
}
