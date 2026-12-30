"use server";

import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createPaymentAdminClient, getPaymentsSiteUrl } from "@/lib/payments/admin";
import {
  createPublicPaymentToken,
  decryptPaymentCredentials,
  encryptPaymentCredentials,
  hashPublicPaymentToken,
  encryptFlutterwaveCredentials,
  decryptFlutterwaveCredentials,
  hashFlutterwaveWebhookSecret,
} from "@/lib/payments/crypto";
import {
  authenticatePesapal,
  registerPesapalIPN,
  submitPesapalOrder,
  type PesapalEnvironment,
} from "@/lib/payments/pesapal";
import { createFlutterwaveCheckout, validateFlutterwaveSecretKey } from "@/lib/payments/flutterwave";
import { verifyFlutterwavePayment } from "@/lib/payments/flutterwave-verification";

import { paymentAmountMatches, paymentCurrencyMatches } from "@/lib/payments/rules";
import { verifyPesapalPayment } from "@/lib/payments/verification";

type ActionResult = { ok: boolean; message: string; url?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function requireSignedIn() {
  if (!isSupabaseConfigured()) throw new Error("XiAV is not connected to its business database.");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") throw new Error("Your session has expired. Sign in again.");
  return { supabase, userId };
}

async function verifyWorkspaceRole(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  userId: string,
  allowed: string[],
): Promise<string> {
  if (!UUID.test(organizationId)) throw new Error("Choose a valid business workspace.");
  const [{ data: membership }, { data: organization }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("organizations")
      .select("is_archived")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);
  if (!membership || !allowed.includes(membership.role) || organization?.is_archived !== false) {
    throw new Error("Your workspace role does not allow this payment action.");
  }
  return membership.role;
}

function normalisePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").slice(0, 24);
}

export async function savePesapalConnection(input: {
  organizationId: string;
  environment: PesapalEnvironment;
  consumerKey: string;
  consumerSecret: string;
}): Promise<ActionResult> {
  try {
    if (!input || !["sandbox", "live"].includes(input.environment)) {
      throw new Error("Choose a valid Pesapal environment.");
    }
    const consumerKey = typeof input.consumerKey === "string" ? input.consumerKey.trim() : "";
    const consumerSecret = typeof input.consumerSecret === "string" ? input.consumerSecret.trim() : "";
    if (consumerKey.length < 8 || consumerKey.length > 256 || consumerSecret.length < 8 || consumerSecret.length > 512) {
      throw new Error("Enter the Pesapal consumer key and consumer secret from the selected environment.");
    }

    const auth = await requireSignedIn();
    await verifyWorkspaceRole(auth.supabase, input.organizationId, auth.userId, ["owner", "admin"]);

    const environment = input.environment;
    const token = await authenticatePesapal(environment, { consumerKey, consumerSecret });
    const siteUrl = getPaymentsSiteUrl();
    const ipnId = await registerPesapalIPN(
      environment,
      token,
      siteUrl + "/api/payments/pesapal/ipn",
    );

    const admin = createPaymentAdminClient();
    const { error } = await admin.from("payment_connections").upsert(
      {
        organization_id: input.organizationId,
        provider: "pesapal",
        environment,
        credentials_encrypted: encryptPaymentCredentials({ consumerKey, consumerSecret }),
        consumer_key_hint: consumerKey.slice(-4).padStart(4, "•"),
        ipn_id: ipnId,
        status: "active",
        enabled: true,
        created_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,provider,environment" },
    );

    if (error) {
      throw new Error("Pesapal credentials were verified, but XiAV could not save the connection. Confirm the payment database migration is applied.");
    }

    await auth.supabase.from("audit_events").insert({
      organization_id: input.organizationId,
      actor_id: auth.userId,
      event_type: "payment_connection.created",
      resource_type: "payment_connection",
      details: { provider: "pesapal", environment },
    });

    return {
      ok: true,
      message: "Pesapal " + environment + " account connected. XiAV registered its payment notification URL.",
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "XiAV could not connect this Pesapal account.",
    };
  }
}



export async function saveFlutterwaveConnection(input: {
  organizationId: string;
  environment: PesapalEnvironment;
  secretKey: string;
  webhookSecret: string;
}): Promise<ActionResult> {
  try {
    if (!input || !["sandbox", "live"].includes(input.environment)) {
      throw new Error("Choose a valid Flutterwave environment.");
    }
    const secretKey = typeof input.secretKey === "string" ? input.secretKey.trim() : "";
    const webhookSecret = typeof input.webhookSecret === "string" ? input.webhookSecret.trim() : "";
    if (secretKey.length < 20 || secretKey.length > 512) {
      throw new Error("Enter the Flutterwave secret key from the selected environment.");
    }
    if (webhookSecret.length < 16 || webhookSecret.length > 512) {
      throw new Error("Enter the webhook secret hash configured in your Flutterwave dashboard.");
    }

    const auth = await requireSignedIn();
    await verifyWorkspaceRole(auth.supabase, input.organizationId, auth.userId, ["owner", "admin"]);
    await validateFlutterwaveSecretKey(secretKey);

    const admin = createPaymentAdminClient();
    const { error } = await admin.from("payment_connections").upsert(
      {
        organization_id: input.organizationId,
        provider: "flutterwave",
        environment: input.environment,
        credentials_encrypted: encryptFlutterwaveCredentials(secretKey),
        consumer_key_hint: secretKey.slice(-4).padStart(4, "•"),
        ipn_id: null,
        webhook_secret_hash: hashFlutterwaveWebhookSecret(webhookSecret),
        status: "active",
        enabled: true,
        created_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,provider,environment" },
    );
    if (error) {
      throw new Error("Flutterwave credentials were verified, but XiAV could not save the connection. Confirm the payment database migration is applied.");
    }

    await auth.supabase.from("audit_events").insert({
      organization_id: input.organizationId,
      actor_id: auth.userId,
      event_type: "payment_connection.created",
      resource_type: "payment_connection",
      details: { provider: "flutterwave", environment: input.environment },
    });

    return {
      ok: true,
      message: "Flutterwave " + input.environment + " account connected. Complete webhook setup in Flutterwave using XiAV's webhook URL before going live.",
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "XiAV could not connect this Flutterwave account." };
  }
}

export async function disableFlutterwaveConnection(input: {
  organizationId: string;
  environment: PesapalEnvironment;
}): Promise<ActionResult> {
  try {
    const auth = await requireSignedIn();
    await verifyWorkspaceRole(auth.supabase, input.organizationId, auth.userId, ["owner", "admin"]);
    const admin = createPaymentAdminClient();
    const { error } = await admin
      .from("payment_connections")
      .update({ enabled: false, status: "disabled", updated_at: new Date().toISOString() })
      .eq("organization_id", input.organizationId)
      .eq("provider", "flutterwave")
      .eq("environment", input.environment);
    if (error) throw new Error("XiAV could not disable the Flutterwave connection.");
    return { ok: true, message: "Flutterwave online payments have been disabled for this business and environment." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not disable the Flutterwave connection." };
  }
}

export async function disablePesapalConnection(input: {
  organizationId: string;
  environment: PesapalEnvironment;
}): Promise<ActionResult> {
  try {
    const auth = await requireSignedIn();
    await verifyWorkspaceRole(auth.supabase, input.organizationId, auth.userId, ["owner", "admin"]);
    const admin = createPaymentAdminClient();
    const { error } = await admin
      .from("payment_connections")
      .update({ enabled: false, status: "disabled", updated_at: new Date().toISOString() })
      .eq("organization_id", input.organizationId)
      .eq("provider", "pesapal")
      .eq("environment", input.environment);
    if (error) throw new Error("XiAV could not disable the payment connection.");
    return { ok: true, message: "Online payments have been disabled for this business and environment." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not disable the payment connection." };
  }
}

export async function createOrderPaymentLink(input: {
  orderId: string;
  provider: "pesapal" | "flutterwave";
  environment: PesapalEnvironment;
}): Promise<ActionResult> {
  try {
    if (!input || !UUID.test(input.orderId) || !["pesapal", "flutterwave"].includes(input.provider) || !["sandbox", "live"].includes(input.environment)) {
      throw new Error("Choose a valid order and payment environment.");
    }
    const auth = await requireSignedIn();
    const { data: order, error: orderError } = await auth.supabase
      .from("orders")
      .select("id,organization_id,order_number,customer_id,status,payment_status,total_amount,currency")
      .eq("id", input.orderId)
      .maybeSingle();

    if (orderError || !order) throw new Error("That order could not be found in your business workspaces.");
    await verifyWorkspaceRole(
      auth.supabase,
      order.organization_id,
      auth.userId,
      ["owner", "admin", "manager", "staff"],
    );

    if (order.status !== "confirmed" && order.status !== "processing") {
      throw new Error("Confirm the order and verify product availability before requesting payment.");
    }
    if (order.payment_status !== "unpaid") {
      throw new Error("Only unpaid orders can receive a new online payment link.");
    }
    const amount = Number(order.total_amount);
    const currency = String(order.currency ?? "").toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency)) {
      throw new Error("This order does not have a valid amount and currency.");
    }

    const admin = createPaymentAdminClient();
    const { data: connections, error: connectionError } = await admin
      .from("payment_connections")
      .select("environment,status,enabled")
      .eq("organization_id", order.organization_id)
      .eq("provider", input.provider)
      .eq("environment", input.environment)
      .eq("status", "active")
      .eq("enabled", true)
      .limit(1);

    if (connectionError || !connections?.length) {
      throw new Error("Connect an active " + (input.provider === "pesapal" ? "Pesapal" : "Flutterwave") + " " + input.environment + " merchant account for this business before creating a payment link.");
    }
    const connection = connections[0];
    const { data: existing, error: existingError } = await admin
      .from("payment_attempts")
      .select("id,status,expires_at")
      .eq("order_id", order.id)
      .in("status", ["created", "pending"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingError) throw new Error("XiAV could not check for an existing payment link.");

    if (existing?.status === "pending") {
      throw new Error("This order already has a payment in progress. XiAV must verify its final provider status before another attempt can be created.");
    }
    if (existing && new Date(existing.expires_at).getTime() > Date.now()) {
      throw new Error("This order already has an active payment link. Use that link or wait for it to expire.");
    }
    if (existing?.status === "created") {
      const { error: expireError } = await admin.from("payment_attempts")
        .update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", existing.id)
        .eq("status", "created");
      if (expireError) throw new Error("XiAV could not safely expire the previous payment link.");
    }

    let customerName = "Customer";
    let customerPhone: string | null = null;
    let customerEmail: string | null = null;
    if (order.customer_id) {
      const { data: customer } = await auth.supabase
        .from("customers")
        .select("name,phone,email")
        .eq("id", order.customer_id)
        .eq("organization_id", order.organization_id)
        .maybeSingle();
      if (customer) {
        customerName = customer.name || customerName;
        customerPhone = customer.phone;
        customerEmail = customer.email;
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
      provider: input.provider,
      environment: connection.environment,
      merchant_reference: merchantReference,
      public_token_hash: hashPublicPaymentToken(publicToken),
      amount,
      currency,
      status: "created",
      customer_name: customerName.slice(0, 120),
      customer_phone: customerPhone ? normalisePhone(customerPhone) : null,
      customer_email: customerEmail?.slice(0, 254) ?? null,
      expires_at: expiresAt,
      created_by: auth.userId,
    });

    if (insertError) {
      if (insertError.code === "23505") {
        throw new Error("This order already has an active payment attempt. Check the Payments workspace.");
      }
      throw new Error("XiAV could not create the payment link. Confirm the payment database migration is applied.");
    }

    await auth.supabase.from("audit_events").insert({
      organization_id: order.organization_id,
      actor_id: auth.userId,
      event_type: "payment.link_created",
      resource_type: "order",
      resource_id: order.id,
      details: { order_number: order.order_number, provider: input.provider, environment: connection.environment },
    });

    return {
      ok: true,
      message: "Payment link created. It expires in 24 hours and can be shared with the customer.",
      url: getPaymentsSiteUrl() + "/pay/" + publicToken,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "XiAV could not create the payment link." };
  }
}

/**
 * Rotates the share token for an unused payment link. It never re-opens or
 * replaces a checkout that has already been started with Pesapal.
 */
export async function renewCreatedPaymentLink(input: {
  attemptId: string;
}): Promise<ActionResult> {
  try {
    if (!input || !UUID.test(input.attemptId)) {
      throw new Error("Choose a valid payment link.");
    }
    const auth = await requireSignedIn();
    const admin = createPaymentAdminClient();
    const { data: attempt, error } = await admin
      .from("payment_attempts")
      .select("id,organization_id,order_id,provider,environment,status,amount,currency,provider_tracking_id,redirect_url")
      .eq("id", input.attemptId)
      .maybeSingle();

    if (error || !attempt) throw new Error("That payment link could not be found.");
    await verifyWorkspaceRole(
      auth.supabase,
      attempt.organization_id,
      auth.userId,
      ["owner", "admin", "manager", "staff"],
    );

    const isUnusedLink = attempt.status === "created" && !attempt.provider_tracking_id;
    const isInFlightCheckout = attempt.status === "pending" &&
      Boolean(attempt.redirect_url) &&
      (attempt.provider === "flutterwave" || Boolean(attempt.provider_tracking_id));
    if (!isUnusedLink && !isInFlightCheckout) {
      throw new Error("This payment link has already been completed or is no longer active.");
    }

    const { data: order, error: orderError } = await auth.supabase
      .from("orders")
      .select("id,status,payment_status,total_amount,currency")
      .eq("id", attempt.order_id)
      .eq("organization_id", attempt.organization_id)
      .maybeSingle();

    if (
      orderError || !order ||
      !["confirmed", "processing"].includes(order.status) ||
      order.payment_status !== "unpaid" ||
      !paymentAmountMatches(order.total_amount, Number(attempt.amount)) ||
      !paymentCurrencyMatches(String(order.currency), String(attempt.currency))
    ) {
      throw new Error("This order is no longer awaiting this payment. Contact the business before sharing another link.");
    }

    if (isUnusedLink) {
      const { data: connection, error: connectionError } = await admin
        .from("payment_connections")
        .select("enabled,status")
        .eq("organization_id", attempt.organization_id)
        .eq("provider", attempt.provider)
        .eq("environment", attempt.environment)
        .maybeSingle();

      if (connectionError || !connection || connection.enabled !== true || connection.status !== "active") {
        throw new Error("Reconnect this business's " + (attempt.provider === "pesapal" ? "Pesapal" : "Flutterwave") + " " + attempt.environment + " account before renewing the link.");
      }
    }

    const token = createPublicPaymentToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    let update = admin
      .from("payment_attempts")
      .update({
        public_token_hash: hashPublicPaymentToken(token),
        ...(isUnusedLink ? { expires_at: expiresAt } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", attempt.id)
      .eq("status", attempt.status);

    update = attempt.provider_tracking_id
      ? update.eq("provider_tracking_id", attempt.provider_tracking_id)
      : update.is("provider_tracking_id", null);

    const { data: renewed, error: updateError } = await update
      .select("id")
      .maybeSingle();

    if (updateError || !renewed) {
      throw new Error("The payment link changed while it was being renewed. Refresh the Payments page and try again.");
    }

    await auth.supabase.from("audit_events").insert({
      organization_id: attempt.organization_id,
      actor_id: auth.userId,
      event_type: "payment.link_renewed",
      resource_type: "order",
      resource_id: order.id,
      details: { attempt_id: attempt.id, environment: attempt.environment },
    });

    return {
      ok: true,
      message: isInFlightCheckout
        ? "A fresh share link is ready for the existing provider checkout. No new payment attempt was created."
        : "A fresh payment link is ready. The previous unused link has been invalidated.",
      url: getPaymentsSiteUrl() + "/pay/" + token,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "XiAV could not renew this payment link.",
    };
  }
}

export async function startPublicPaymentCheckout(input: {
  token: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
}): Promise<ActionResult> {
  try {
    const rawToken = typeof input?.token === "string" ? input.token : "";
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(rawToken)) throw new Error("This payment link is invalid.");
    const customerName = typeof input.customerName === "string" ? input.customerName.trim().slice(0, 120) : "";
    const customerPhone = normalisePhone(typeof input.customerPhone === "string" ? input.customerPhone : "");
    const customerEmail = typeof input.customerEmail === "string" ? input.customerEmail.trim().toLowerCase().slice(0, 254) : "";

    if (customerName.length < 2) throw new Error("Enter your name.");
    if (customerPhone.length < 8 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      throw new Error("Enter a valid phone number or email address so the payment provider can identify your payment.");
    }
    if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      throw new Error("Enter a valid email address.");
    }

    const admin = createPaymentAdminClient();
    const tokenHash = hashPublicPaymentToken(rawToken);
    const { data: attempt, error: attemptError } = await admin
      .from("payment_attempts")
      .select("id,organization_id,order_id,provider,environment,merchant_reference,provider_tracking_id,public_token_hash,amount,currency,status,redirect_url,customer_name,customer_phone,customer_email,expires_at")
      .eq("public_token_hash", tokenHash)
      .maybeSingle();

    if (attemptError || !attempt || !["pesapal", "flutterwave"].includes(attempt.provider)) throw new Error("This payment link could not be found.");
    if (attempt.status === "completed") throw new Error("This order has already been paid.");
    if (attempt.status === "reversed" || attempt.status === "under_review" || attempt.status === "failed") {
      throw new Error("This payment attempt is no longer active. Contact the business for assistance.");
    }

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("id,organization_id,order_number,status,payment_status,total_amount,currency,customer_id")
      .eq("id", attempt.order_id)
      .eq("organization_id", attempt.organization_id)
      .maybeSingle();
    if (orderError || !order) throw new Error("The order for this payment link is unavailable.");
    if (order.status !== "confirmed" && order.status !== "processing") {
      throw new Error("The business has not confirmed this order for payment.");
    }
    if (order.payment_status !== "unpaid") throw new Error("This order is not awaiting payment.");
    if (
      !paymentAmountMatches(order.total_amount, Number(attempt.amount)) ||
      !paymentCurrencyMatches(String(order.currency), String(attempt.currency))
    ) {
      throw new Error("The confirmed order amount or currency has changed. Contact the business for a corrected payment link.");
    }

    if (attempt.status === "pending") {
      if (attempt.redirect_url && (attempt.provider === "flutterwave" || attempt.provider_tracking_id)) {
        return { ok: true, url: attempt.redirect_url, message: "Returning to the existing secure checkout." };
      }
      throw new Error("This checkout has already started. Contact the business before attempting another payment.");
    }

    if (new Date(attempt.expires_at).getTime() <= Date.now() || attempt.status === "expired") {
      throw new Error("This payment link has expired. Contact the business for a new link.");
    }
    const { data: connection, error: connectionError } = await admin
      .from("payment_connections")
      .select("credentials_encrypted,environment,ipn_id,webhook_secret_hash,enabled,status")
      .eq("organization_id", attempt.organization_id)
      .eq("provider", attempt.provider)
      .eq("environment", attempt.environment)
      .maybeSingle();

    if (
      connectionError || !connection || connection.enabled !== true ||
      connection.status !== "active" ||
      (attempt.provider === "pesapal" && !connection.ipn_id)
    ) {
      throw new Error("This business's online payment account is not available. Contact the business.");
    }

    if (attempt.provider === "flutterwave") {
      if (!connection.webhook_secret_hash) {
        throw new Error("This business's Flutterwave webhook has not been configured. Contact the business.");
      }
      const secretKey = decryptFlutterwaveCredentials(connection.credentials_encrypted);
      const siteUrl = getPaymentsSiteUrl();
      const checkoutUrl = await createFlutterwaveCheckout({
        secretKey,
        merchantReference: attempt.merchant_reference,
        amount: Number(attempt.amount),
        currency: attempt.currency,
        redirectUrl: siteUrl + "/api/payments/flutterwave/callback?attempt=" + attempt.id,
        customerName,
        customerPhone,
        customerEmail,
        description: "XiAV order " + order.order_number,
      });
      const { error: updateError } = await admin
        .from("payment_attempts")
        .update({
          provider_tracking_id: null,
          redirect_url: checkoutUrl,
          status: "pending",
          customer_name: customerName,
          customer_phone: customerPhone || null,
          customer_email: customerEmail || null,
          checkout_started_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", attempt.id)
        .eq("public_token_hash", tokenHash);
      if (updateError) {
        throw new Error("Flutterwave created a checkout, but XiAV could not save its reference. Retry this same payment link.");
      }
      return { ok: true, url: checkoutUrl, message: "Opening Flutterwave secure checkout." };
    }

    const credentials = decryptPaymentCredentials(connection.credentials_encrypted);
    const token = await authenticatePesapal(
      connection.environment as PesapalEnvironment,
      credentials,
    );
    const siteUrl = getPaymentsSiteUrl();
    const callbackUrl = siteUrl + "/api/payments/pesapal/callback?attempt=" + attempt.id;
    const names = customerName.split(/\s+/);
    const checkout = await submitPesapalOrder({
      environment: connection.environment as PesapalEnvironment,
      token,
      merchantReference: attempt.merchant_reference,
      amount: Number(attempt.amount),
      currency: attempt.currency,
      description: "XiAV order " + order.order_number,
      callbackUrl,
      notificationId: connection.ipn_id,
      phone: customerPhone,
      email: customerEmail,
      firstName: names[0] || "Customer",
      lastName: names.slice(1).join(" ") || "Customer",
    });

    const { error: updateError } = await admin
      .from("payment_attempts")
      .update({
        provider_tracking_id: checkout.trackingId,
        redirect_url: checkout.redirectUrl,
        status: "pending",
        customer_name: customerName,
        customer_phone: customerPhone || null,
        customer_email: customerEmail || null,
        checkout_started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", attempt.id)
      .eq("public_token_hash", tokenHash);

    if (updateError) {
      throw new Error("The payment provider created a checkout, but XiAV could not save its reference. Retry this same payment link.");
    }

    return { ok: true, url: checkout.redirectUrl, message: "Opening Pesapal secure checkout." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "XiAV could not start this payment." };
  }
}


/**
 * Re-checks a payment with its provider for an authorised workspace member.
 * It never accepts a client-supplied paid/unpaid value.
 */
export async function refreshPaymentAttemptStatus(input: {
  attemptId: string;
}): Promise<ActionResult> {
  try {
    if (!input || !UUID.test(input.attemptId)) {
      throw new Error("Choose a valid payment attempt.");
    }

    const auth = await requireSignedIn();
    const admin = createPaymentAdminClient();
    const { data: attempt, error } = await admin
      .from("payment_attempts")
      .select("id,organization_id,provider,merchant_reference,provider_tracking_id,status,expires_at")
      .eq("id", input.attemptId)
      .maybeSingle();

    if (error || !attempt) throw new Error("That payment attempt could not be found.");
    await verifyWorkspaceRole(
      auth.supabase,
      attempt.organization_id,
      auth.userId,
      ["owner", "admin", "manager", "staff"],
    );

    if (attempt.status === "created") {
      if (new Date(attempt.expires_at).getTime() <= Date.now()) {
        const { error: expireError } = await admin
          .from("payment_attempts")
          .update({ status: "expired", updated_at: new Date().toISOString() })
          .eq("id", attempt.id)
          .eq("status", "created");
        if (expireError) throw new Error("XiAV could not expire this unused payment link.");
        return { ok: true, message: "The unused payment link has expired. You can create a new link for the order." };
      }
      return { ok: true, message: "The payment link is ready, but the customer has not started secure checkout yet." };
    }

    if (!attempt.provider_tracking_id) {
      throw new Error(attempt.provider === "flutterwave"
        ? "Flutterwave has not yet sent a transaction reference. Keep this checkout open; XiAV will update it when the provider confirms the result."
        : "The payment provider has not returned a transaction reference for this attempt yet.");
    }

    const result = attempt.provider === "flutterwave"
      ? await verifyFlutterwavePayment(attempt.merchant_reference, attempt.provider_tracking_id)
      : await verifyPesapalPayment(attempt.merchant_reference, attempt.provider_tracking_id);

    const providerName = attempt.provider === "flutterwave" ? "Flutterwave" : "Pesapal";
    const messages: Record<typeof result.status, string> = {
      pending: providerName + " still reports this payment as pending. Do not create another payment link or ask the customer to pay again.",
      completed: providerName + " has verified the payment. XiAV marked the order as paid.",
      failed: providerName + " verified that this attempt failed. The order remains unpaid; you can create a new payment link.",
      reversed: providerName + " reports a reversed payment. XiAV flagged the order for review.",
      under_review: providerName + " reports a transaction that needs manual review. Do not request another payment until it is resolved.",
    };

    return { ok: true, message: messages[result.status] };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error
        ? error.message
        : "XiAV could not refresh this payment status.",
    };
  }
}
