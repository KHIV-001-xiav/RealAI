import { NextRequest, NextResponse } from "next/server";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";
import { verifyAndApplyXiAVSubscriptionPayment } from "@/lib/payments/xiav-subscription-checkout";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TX_REF_PATTERN = /^XIAVSUB-[A-Za-z0-9-]{20,40}$/;

function resultRedirect(request: NextRequest, result: string) {
  const url = new URL("/dashboard/plans", request.url);
  url.searchParams.set("payment", result);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const merchantReference = params.get("tx_ref") ?? "";
  const transactionId = params.get("transaction_id") ?? "";
  const providerStatus = (params.get("status") ?? "").toLowerCase();

  if (!TX_REF_PATTERN.test(merchantReference)) {
    return resultRedirect(request, "not-confirmed");
  }

  if (providerStatus !== "successful") {
    if (providerStatus === "cancelled" || providerStatus === "failed") {
      const admin = createPlatformAdminClient();
      await admin.from("xiav_subscription_payment_attempts")
        .update({ status: providerStatus === "cancelled" ? "cancelled" : "failed", updated_at: new Date().toISOString() })
        .eq("provider", "flutterwave")
        .eq("merchant_reference", merchantReference)
        .eq("status", "pending");
    }
    return resultRedirect(request, providerStatus === "cancelled" ? "cancelled" : "not-confirmed");
  }

  if (!/^\d{1,24}$/.test(transactionId)) {
    return resultRedirect(request, "pending-verification");
  }

  try {
    const result = await verifyAndApplyXiAVSubscriptionPayment(merchantReference, transactionId);
    if (result === "completed" || result === "already_completed") return resultRedirect(request, "success");
    if (result === "under_review") return resultRedirect(request, "review");
    if (result === "failed" || result === "reversed") return resultRedirect(request, "failed");
    return resultRedirect(request, "pending-verification");
  } catch {
    // The webhook may still deliver the event; the plans page never grants access on redirect alone.
    return resultRedirect(request, "pending-verification");
  }
}
