import { NextRequest, NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import { verifyPesapalPayment } from "@/lib/payments/verification";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const attemptId = params.get("attempt") ?? "";
  const trackingId = params.get("OrderTrackingId") ?? "";
  const merchantReference = params.get("OrderMerchantReference") ?? "";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) {
    return NextResponse.json({ error: "Payment return reference is invalid." }, { status: 400 });
  }

  try {
    const admin = createPaymentAdminClient();
    const { data: attempt, error } = await admin
      .from("payment_attempts")
      .select("id,merchant_reference")
      .eq("id", attemptId)
      .maybeSingle();

    if (error || !attempt || attempt.merchant_reference !== merchantReference) {
      return NextResponse.json({ error: "Payment return could not be matched to XiAV's records." }, { status: 404 });
    }
    if (!trackingId) {
      redirect("/payment-status/" + attemptId);
    }
    await verifyPesapalPayment(merchantReference, trackingId);
  } catch {
    // The IPN may arrive later. The status page reads the stored verified state
    // and will continue to show pending until Pesapal's confirmation is checked.
  }

  redirect("/payment-status/" + attemptId);
}
