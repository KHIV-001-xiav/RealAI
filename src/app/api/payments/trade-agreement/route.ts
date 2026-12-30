import { randomUUID } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createPaymentAdminClient, getPaymentsSiteUrl } from "@/lib/payments/admin";
import {
  createPublicPaymentToken,
  hashPublicPaymentToken,
} from "@/lib/payments/crypto";
import { chooseMarketplacePaymentProvider } from "@/lib/payments/marketplace-provider";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json(
    { ok: status >= 200 && status < 300, message, ...extra },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function providerCheckoutUrl(provider: string, rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:") return null;
    if (provider === "flutterwave" && url.hostname === "checkout.flutterwave.com") return url.toString();
    if (provider === "pesapal" && (url.hostname === "pesapal.com" || url.hostname.endsWith(".pesapal.com"))) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * A buyer can request checkout only for their own confirmed marketplace
 * agreement. The supplier's workspace, order, total, currency and live
 * merchant connection are all read on the server.
 */
export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return json("XiAV is not connected to its business database.", 503);
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  if (!token || token.length > 4096) {
    return json("Your sign-in session is missing or invalid. Sign in again.", 401);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return json("That payment request is too large.", 413);
  }

  let agreementId = "";
  try {
    const raw = await request.text();
    if (raw.length > 4096) return json("That payment request is too large.", 413);
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json("XiAV could not read that trade agreement.", 400);
    }
    const candidate = (body as { agreementId?: unknown }).agreementId;
    agreementId = typeof candidate === "string" ? candidate.trim() : "";
  } catch {
    return json("XiAV could not read that trade agreement.", 400);
  }

  if (!UUID.test(agreementId)) {
    return json("Choose a valid trade agreement.", 400);
  }

  try {
    const { url, publishableKey } = getSupabasePublicConfig();
    const authClient = createSupabaseClient(url, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { Authorization: "Bearer " + token },
      },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    const buyerId = authData.user?.id;
    if (authError || !buyerId) {
      return json("Your XiAV session has expired. Sign in again.", 401);
    }

    const admin = createPaymentAdminClient();
    const { data: agreement, error: agreementError } = await admin
      .from("trade_agreements")
      .select("id,agreement_number,buyer_user_id,supplier_organization_id,status,currency")
      .eq("id", agreementId)
      .maybeSingle();

    if (agreementError || !agreement || agreement.buyer_user_id !== buyerId) {
      return json("This trade agreement does not belong to your signed-in account.", 404);
    }
    if (!["confirmed", "dispatched"].includes(agreement.status)) {
      return json("The supplier order must be confirmed before you can pay.", 409);
    }

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("id,organization_id,order_number,status,payment_status,total_amount,currency")
      .eq("trade_agreement_id", agreement.id)
      .eq("organization_id", agreement.supplier_organization_id)
      .maybeSingle();

    if (orderError || !order) {
      return json("The supplier's confirmed order could not be found. Contact the supplier.", 404);
    }
    if (!["confirmed", "processing"].includes(order.status)) {
      return json("This supplier order is not currently open for payment.", 409);
    }
    if (order.payment_status !== "unpaid") {
      return json("This supplier order is no longer awaiting payment.", 409);
    }

    const amount = Number(order.total_amount);
    const currency = String(order.currency ?? "").trim().toUpperCase();
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !/^[A-Z]{3}$/.test(currency) ||
      currency !== String(agreement.currency ?? "").trim().toUpperCase()
    ) {
      return json("The supplier order's amount or currency needs to be checked by the supplier.", 409);
    }

    const { data: connectionRows, error: connectionError } = await admin
      .from("payment_connections")
      .select("provider")
      .eq("organization_id", order.organization_id)
      .eq("environment", "live")
      .eq("status", "active")
      .eq("enabled", true)
      .in("provider", ["pesapal", "flutterwave"]);

    if (connectionError) {
      return json("XiAV could not check the supplier's live payment options. Try again.", 503);
    }
    const availableProviders = (connectionRows ?? []).map((connection) => String(connection.provider));
    const provider = chooseMarketplacePaymentProvider(currency, availableProviders);
    if (!provider) {
      return json(
        "This supplier has not connected an active live online payment account yet. Contact the supplier to arrange payment.",
        409,
      );
    }

    const { data: existing, error: existingError } = await admin
      .from("payment_attempts")
      .select("id,provider,environment,status,redirect_url,expires_at")
      .eq("order_id", order.id)
      .in("status", ["created", "pending"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingError) {
      return json("XiAV could not check the current payment attempt. Refresh and try again.", 503);
    }
    if (existing?.status === "pending") {
      const existingUrl = existing.environment === "live" &&
        availableProviders.includes(existing.provider)
        ? providerCheckoutUrl(existing.provider, existing.redirect_url)
        : null;
      if (existingUrl) {
        return json("Returning to the supplier's existing secure checkout.", 200, { url: existingUrl });
      }
      return json(
        "A payment is already in progress for this order. Complete it or contact the supplier before starting another.",
        409,
      );
    }

    if (existing?.status === "created") {
      const { error: expireError } = await admin
        .from("payment_attempts")
        .update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", existing.id)
        .eq("status", "created");
      if (expireError) {
        return json("XiAV could not safely refresh the previous payment link. Try again.", 503);
      }
    }

    const id = randomUUID();
    const publicToken = createPublicPaymentToken();
    const merchantReference = "XIAV_" + id.replace(/-/g, "");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { error: insertError } = await admin.from("payment_attempts").insert({
      id,
      organization_id: order.organization_id,
      order_id: order.id,
      provider,
      environment: "live",
      merchant_reference: merchantReference,
      public_token_hash: hashPublicPaymentToken(publicToken),
      amount,
      currency,
      status: "created",
      customer_name: "Marketplace buyer",
      customer_phone: null,
      customer_email: null,
      expires_at: expiresAt,
      created_by: buyerId,
    });

    if (insertError) {
      if (insertError.code === "23505") {
        return json(
          "A checkout for this order was just created. Refresh the agreement and try again.",
          409,
        );
      }
      return json("XiAV could not create the secure payment link. Try again.", 503);
    }

    await admin.from("audit_events").insert({
      organization_id: order.organization_id,
      actor_id: buyerId,
      event_type: "payment.link_created",
      resource_type: "order",
      resource_id: order.id,
      details: {
        order_number: order.order_number,
        agreement_number: agreement.agreement_number,
        provider,
        environment: "live",
        channel: "marketplace_buyer",
      },
    });

    const paymentUrl = getPaymentsSiteUrl() + "/pay/" + publicToken;
    return json(
      "Secure checkout is ready. Review the order and confirm payment with your provider.",
      200,
      { url: paymentUrl },
    );
  } catch (error) {
    console.error(
      "[XiAV marketplace payment link]",
      error instanceof Error ? error.name : "UnknownError",
    );
    return json("XiAV could not prepare this payment. No money has been taken. Try again.", 503);
  }
}
