import "server-only";

import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { getFlutterwaveTransaction } from "@/lib/payments/flutterwave";

export type XiAVSubscriptionPaymentResult =
  | "completed"
  | "already_completed"
  | "pending"
  | "failed"
  | "reversed"
  | "under_review";

const TX_REF_PATTERN = /^XIAVSUB-[A-Za-z0-9-]{20,40}$/;
const TRANSACTION_ID_PATTERN = /^\d{1,24}$/;

/**
 * A browser redirect or webhook is only a notification. XiAV always fetches
 * the transaction from Flutterwave, compares it with the stored invoice
 * attempt, then lets a service-role-only database function activate access.
 */
export async function verifyAndApplyXiAVSubscriptionPayment(
  merchantReference: string,
  transactionId: string,
): Promise<XiAVSubscriptionPaymentResult> {
  if (!TX_REF_PATTERN.test(merchantReference) || !TRANSACTION_ID_PATTERN.test(transactionId)) {
    throw new Error("The subscription payment reference is invalid.");
  }

  const secretKey = process.env.XIAV_FLUTTERWAVE_SECRET_KEY?.trim();
  if (!secretKey) throw new Error("XiAV's Flutterwave collection account is not configured.");

  const admin = createPlatformAdminClient();
  const { data: attempt, error: attemptError } = await admin
    .from("xiav_subscription_payment_attempts")
    .select("id,invoice_id,organization_id,merchant_reference,provider_transaction_id,amount_ugx,currency,status")
    .eq("provider", "flutterwave")
    .eq("merchant_reference", merchantReference)
    .maybeSingle();

  if (attemptError || !attempt) throw new Error("The subscription payment reference was not found.");

  if (attempt.status === "completed") {
    if (attempt.provider_transaction_id === transactionId) return "already_completed";
    throw new Error("This subscription invoice has already been paid.");
  }

  if (attempt.provider_transaction_id && attempt.provider_transaction_id !== transactionId) {
    throw new Error("The Flutterwave transaction ID does not match XiAV's payment attempt.");
  }

  const verified = await getFlutterwaveTransaction({ secretKey, transactionId });
  if (verified.tx_ref !== merchantReference) {
    throw new Error("Flutterwave's transaction reference does not match XiAV's invoice.");
  }

  const providerStatus = String(verified.status ?? "").toLowerCase();
  if (providerStatus !== "successful") {
    const status: XiAVSubscriptionPaymentResult =
      providerStatus === "reversed" ? "reversed" :
      providerStatus === "failed" || providerStatus === "cancelled" ? "failed" : "pending";
    if (status !== "pending") {
      await admin.from("xiav_subscription_payment_attempts")
        .update({ status, provider_transaction_id: transactionId, updated_at: new Date().toISOString() })
        .eq("id", attempt.id)
        .eq("status", "pending");
    }
    return status;
  }

  const verifiedAmount = Number(verified.amount);
  const verifiedCurrency = String(verified.currency ?? "").toUpperCase();
  if (!Number.isSafeInteger(verifiedAmount)
      || verifiedAmount !== Number(attempt.amount_ugx)
      || verifiedCurrency !== "UGX"
      || attempt.currency !== "UGX") {
    await admin.from("xiav_subscription_payment_attempts")
      .update({
        status: "under_review",
        provider_transaction_id: transactionId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", attempt.id)
      .eq("status", "pending");
    return "under_review";
  }

  const { data, error } = await admin.rpc("apply_xiav_subscription_flutterwave_payment", {
    p_attempt_id: attempt.id,
    p_merchant_reference: merchantReference,
    p_transaction_id: transactionId,
    p_amount_ugx: verifiedAmount,
    p_currency: verifiedCurrency,
    p_payment_method: verified.payment_type ?? null,
  });

  if (error || !data || typeof data.status !== "string") {
    throw new Error("XiAV could not safely record the verified subscription payment.");
  }

  if (data.status === "completed" || data.status === "already_completed") {
    return data.status;
  }
  throw new Error("XiAV received an unrecognised subscription payment result.");
}
