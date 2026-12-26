import "server-only";

import { createPaymentAdminClient } from "@/lib/payments/admin";
import { decryptPaymentCredentials } from "@/lib/payments/crypto";
import {
  authenticatePesapal,
  getPesapalTransactionStatus,
  pesapalStatusCode,
  type PesapalEnvironment,
} from "@/lib/payments/pesapal";

export type VerifiedPaymentResult = {
  attemptId: string;
  status: "pending" | "completed" | "failed" | "reversed" | "under_review";
};

function moneyMatches(actual: unknown, expected: number): boolean {
  const value = Number(actual);
  return Number.isFinite(value) &&
    Math.round(value * 100) === Math.round(expected * 100);
}

/**
 * The IPN/callback is only a signal. The final result always comes from a
 * fresh server-to-server GetTransactionStatus request to Pesapal.
 */
export async function verifyPesapalPayment(
  merchantReference: string,
  trackingId: string,
): Promise<VerifiedPaymentResult> {
  if (!/^[A-Za-z0-9_.:-]{1,50}$/.test(merchantReference) || trackingId.length > 100) {
    throw new Error("The payment notification reference is invalid.");
  }

  const admin = createPaymentAdminClient();
  const { data: attempt, error: attemptError } = await admin
    .from("payment_attempts")
    .select("id,organization_id,order_id,provider,environment,merchant_reference,provider_tracking_id,amount,currency,status")
    .eq("provider", "pesapal")
    .eq("merchant_reference", merchantReference)
    .maybeSingle();

  if (attemptError || !attempt) throw new Error("The payment reference was not found.");
  if (attempt.provider_tracking_id !== trackingId) {
    throw new Error("The payment tracking reference does not match XiAV's record.");
  }

  const { data: connection, error: connectionError } = await admin
    .from("payment_connections")
    .select("credentials_encrypted,environment,ipn_id,enabled,status")
    .eq("organization_id", attempt.organization_id)
    .eq("provider", "pesapal")
    .eq("environment", attempt.environment)
    .maybeSingle();

  if (
    connectionError ||
    !connection ||
    connection.enabled !== true ||
    connection.status !== "active" ||
    !connection.ipn_id
  ) {
    throw new Error("The business payment connection is not active.");
  }

  const credentials = decryptPaymentCredentials(connection.credentials_encrypted);
  const token = await authenticatePesapal(
    connection.environment as PesapalEnvironment,
    credentials,
  );
  const providerStatus = await getPesapalTransactionStatus({
    environment: connection.environment as PesapalEnvironment,
    token,
    trackingId,
  });

  if (
    providerStatus.order_tracking_id !== trackingId ||
    providerStatus.merchant_reference !== merchantReference ||
    !moneyMatches(providerStatus.amount, Number(attempt.amount)) ||
    String(providerStatus.currency ?? "").toUpperCase() !== String(attempt.currency).toUpperCase()
  ) {
    throw new Error("Pesapal's verified transaction details do not match this XiAV order.");
  }

  const statusCode = pesapalStatusCode(providerStatus);
  const { data: result, error: applyError } = await admin.rpc(
    "apply_verified_pesapal_payment",
    {
      p_attempt_id: attempt.id,
      p_merchant_reference: merchantReference,
      p_tracking_id: trackingId,
      p_status_code: statusCode,
      p_amount: Number(providerStatus.amount),
      p_currency: String(providerStatus.currency).toUpperCase(),
      p_confirmation_code: providerStatus.confirmation_code ?? null,
      p_payment_method: providerStatus.payment_method ?? null,
      p_status_description: providerStatus.payment_status_description ??
        providerStatus.description ?? null,
    },
  );

  if (applyError || !result || typeof result.status !== "string") {
    throw new Error("XiAV could not safely record the verified payment result.");
  }

  const accepted = ["pending", "completed", "failed", "reversed", "under_review"] as const;
  if (!accepted.includes(result.status as typeof accepted[number])) {
    throw new Error("XiAV received an unrecognised payment state.");
  }

  return { attemptId: attempt.id, status: result.status as VerifiedPaymentResult["status"] };
}
