import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyAndApplyXiAVSubscriptionPayment } from "@/lib/payments/xiav-subscription-checkout";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type FlutterwaveWebhook = {
  type?: unknown;
  data?: {
    id?: unknown;
    tx_ref?: unknown;
  };
};

function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected || provided.length > 512 || expected.length > 512) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.XIAV_FLUTTERWAVE_WEBHOOK_HASH ?? "";
  const providedSecret = request.headers.get("verif-hash") ?? "";
  if (!expectedSecret) return NextResponse.json({ status: "not_configured" }, { status: 503 });
  if (!secretMatches(providedSecret, expectedSecret)) {
    return NextResponse.json({ status: "rejected" }, { status: 401 });
  }

  let payload: FlutterwaveWebhook;
  try {
    payload = await request.json() as FlutterwaveWebhook;
  } catch {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  const merchantReference = typeof payload.data?.tx_ref === "string" ? payload.data.tx_ref : "";
  const transactionId = payload.data?.id == null ? "" : String(payload.data.id);

  // A shared merchant webhook may deliver events that are unrelated to XiAV SaaS invoices.
  if (!/^XIAVSUB-[A-Za-z0-9-]{20,40}$/.test(merchantReference)
      || !/^\d{1,24}$/.test(transactionId)) {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  try {
    const result = await verifyAndApplyXiAVSubscriptionPayment(merchantReference, transactionId);
    return NextResponse.json({ status: result }, { status: 200 });
  } catch {
    // Ask Flutterwave to retry if its API or XiAV's database is temporarily unavailable.
    return NextResponse.json({ status: "retry" }, { status: 500 });
  }
}
