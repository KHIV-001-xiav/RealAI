import "server-only";

import { createHash } from "node:crypto";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import { decryptFlutterwaveCredentials, hashFlutterwaveWebhookSecret } from "@/lib/payments/crypto";
import { paymentAmountMatches, paymentCurrencyMatches } from "@/lib/payments/rules";
import { getFlutterwaveTransaction } from "@/lib/payments/flutterwave";

export type FlutterwaveVerifiedPaymentResult = {
  attemptId: string;
  status: "pending" | "completed" | "failed" | "reversed" | "under_review";
};

export function digestFlutterwaveWebhookSecret(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export async function verifyFlutterwaveWebhookSecret(
  organizationId: string,
  environment: "sandbox" | "live",
  providedSecret: string,
): Promise<boolean> {
  if (!providedSecret || providedSecret.length > 512) return false;
  const admin = createPaymentAdminClient();
  const digest = digestFlutterwaveWebhookSecret(providedSecret);
  const { data, error } = await admin
    .from("payment_connections")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("provider", "flutterwave")
    .eq("environment", environment)
    .eq("webhook_secret_hash", digest)
    .eq("enabled", true)
    .eq("status", "active")
    .maybeSingle();
  return !error && Boolean(data);
}

/**
 * Redirects and webhooks are signals only. This function independently asks
 * Flutterwave to verify the transaction, then writes through a restricted RPC.
 */
export async function verifyFlutterwavePayment(
  merchantReference: string,
  transactionId: string,
): Promise<FlutterwaveVerifiedPaymentResult> {
  if (!/^[A-Za-z0-9_.:-]{1,50}$/.test(merchantReference) || !/^\d{1,24}$/.test(transactionId)) {
    throw new Error("The payment notification reference is invalid.");
  }

  const admin = createPaymentAdminClient();
  const { data: attempt, error: attemptError } = await admin
    .from("payment_attempts")
    .select("id,organization_id,order_id,provider,environment,merchant_reference,provider_tracking_id,amount,currency,status")
    .eq("provider", "flutterwave")
    .eq("merchant_reference", merchantReference)
    .maybeSingle();

  if (attemptError || !attempt) throw new Error("The payment reference was not found.");
  if (attempt.provider_tracking_id && attempt.provider_tracking_id !== transactionId) {
    throw new Error("The Flutterwave transaction ID does not match XiAV's record.");
  }

  const { data: connection, error: connectionError } = await admin
    .from("payment_connections")
    .select("credentials_encrypted,environment")
    .eq("organization_id", attempt.organization_id)
    .eq("provider", "flutterwave")
    .eq("environment", attempt.environment)
    .maybeSingle();

  // A business may disable new checkouts while a started transaction remains
  // pending. Existing transactions can still be verified with saved credentials.
  if (connectionError || !connection) {
    throw new Error("The merchant payment connection is unavailable for verification.");
  }

  const secretKey = decryptFlutterwaveCredentials(connection.credentials_encrypted);
  const verified = await getFlutterwaveTransaction({ secretKey, transactionId });

  if (verified.tx_ref !== merchantReference) {
    throw new Error("Flutterwave's transaction reference does not match this XiAV order.");
  }

  const providerStatus = verified.status.toLowerCase();
  let statusCode: 0 | 1 | 2 | 3;
  if (providerStatus === "successful") statusCode = 1;
  else if (providerStatus === "failed" || providerStatus === "cancelled") statusCode = 2;
  else if (providerStatus === "reversed") statusCode = 3;
  else statusCode = 0;

  if (statusCode === 1 && (
    !paymentAmountMatches(verified.amount, Number(attempt.amount)) ||
    !paymentCurrencyMatches(verified.currency, String(attempt.currency))
  )) {
    throw new Error("Flutterwave's verified amount or currency does not match this XiAV order.");
  }

  const { data: result, error: applyError } = await admin.rpc(
    "apply_verified_flutterwave_payment",
    {
      p_attempt_id: attempt.id,
      p_merchant_reference: merchantReference,
      p_transaction_id: transactionId,
      p_status_code: statusCode,
      p_amount: statusCode === 1 ? Number(verified.amount) : Number(attempt.amount),
      p_currency: statusCode === 1 ? String(verified.currency).toUpperCase() : String(attempt.currency).toUpperCase(),
      p_payment_method: verified.payment_type ?? null,
      p_status_description: verified.processor_response ?? providerStatus,
    },
  );

  if (applyError || !result || typeof result.status !== "string") {
    throw new Error("XiAV could not safely record the verified Flutterwave payment result.");
  }

  const accepted = ["pending", "completed", "failed", "reversed", "under_review"] as const;
  if (!accepted.includes(result.status as typeof accepted[number])) {
    throw new Error("XiAV received an unrecognised Flutterwave payment state.");
  }

  return { attemptId: attempt.id, status: result.status as FlutterwaveVerifiedPaymentResult["status"] };
}
