import { NextRequest, NextResponse } from "next/server";
import { createPaymentAdminClient } from "@/lib/payments/admin";
import {
  verifyFlutterwavePayment,
  verifyFlutterwaveWebhookSecret,
} from "@/lib/payments/flutterwave-verification";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type FlutterwaveWebhook = {
  type?: unknown;
  data?: {
    id?: unknown;
    tx_ref?: unknown;
  };
};

export async function POST(request: NextRequest) {
  const providedSecret = request.headers.get("verif-hash") ?? "";
  if (!providedSecret || providedSecret.length > 512) {
    return NextResponse.json({ status: "rejected" }, { status: 401 });
  }

  let payload: FlutterwaveWebhook;
  try {
    payload = await request.json() as FlutterwaveWebhook;
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 400 });
  }

  const merchantReference = typeof payload.data?.tx_ref === "string" ? payload.data.tx_ref : "";
  const transactionId = payload.data?.id == null ? "" : String(payload.data.id);
  if (!/^[A-Za-z0-9_.:-]{1,50}$/.test(merchantReference) || !/^\d{1,24}$/.test(transactionId)) {
    return NextResponse.json({ status: "invalid" }, { status: 400 });
  }

  try {
    const admin = createPaymentAdminClient();
    const { data: attempt, error } = await admin
      .from("payment_attempts")
      .select("organization_id,environment,provider,merchant_reference")
      .eq("provider", "flutterwave")
      .eq("merchant_reference", merchantReference)
      .maybeSingle();

    if (error || !attempt) return NextResponse.json({ status: "not_found" }, { status: 404 });

    const validSecret = await verifyFlutterwaveWebhookSecret(
      attempt.organization_id,
      attempt.environment,
      providedSecret,
    );
    if (!validSecret) return NextResponse.json({ status: "rejected" }, { status: 401 });

    await verifyFlutterwavePayment(merchantReference, transactionId);
    return NextResponse.json({ status: "received" }, { status: 200 });
  } catch {
    // Non-2xx asks Flutterwave to retry when verification or persistence failed.
    return NextResponse.json({ status: "retry" }, { status: 500 });
  }
}
