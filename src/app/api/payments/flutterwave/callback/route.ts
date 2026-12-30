import { NextRequest, NextResponse } from "next/server";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import { verifyFlutterwavePayment } from "@/lib/payments/flutterwave-verification";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const attemptId = params.get("attempt") ?? "";
  const transactionId = params.get("transaction_id") ?? "";
  const merchantReference = params.get("tx_ref") ?? "";
  const statusUrl = new URL("/payment-status/" + attemptId, request.url);

  if (!UUID.test(attemptId)) {
    return NextResponse.json({ error: "Payment return reference is invalid." }, { status: 400 });
  }

  try {
    const admin = createPaymentAdminClient();
    const { data: attempt, error } = await admin
      .from("payment_attempts")
      .select("id,provider,merchant_reference")
      .eq("id", attemptId)
      .maybeSingle();

    if (error || !attempt || attempt.provider !== "flutterwave" ||
        attempt.merchant_reference !== merchantReference) {
      return NextResponse.json({ error: "Payment return could not be matched to XiAV's records." }, { status: 404 });
    }

    if (/^\d{1,24}$/.test(transactionId)) {
      await verifyFlutterwavePayment(merchantReference, transactionId);
    }
  } catch {
    // Webhook or a later server-side status check can complete a pending attempt.
  }

  return NextResponse.redirect(statusUrl);
}
