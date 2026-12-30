import "server-only";

export type FlutterwaveEnvironment = "sandbox" | "live";

type FlutterwaveEnvelope<T> = {
  status?: string;
  message?: string;
  data?: T;
};

export type FlutterwaveVerifiedTransaction = {
  id: number | string;
  tx_ref: string;
  amount: number | string;
  currency: string;
  status: string;
  payment_type?: string | null;
  processor_response?: string | null;
};

const API_BASE = "https://api.flutterwave.com/v3";

async function requestJson<T>(
  url: string,
  secretKey: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: "Bearer " + secretKey,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error("Could not reach Flutterwave. Check the connection and retry.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Flutterwave returned an unreadable response.");
  }

  if (!response.ok || !payload || typeof payload !== "object" ||
      (payload as FlutterwaveEnvelope<unknown>).status !== "success") {
    throw new Error("Flutterwave could not process the request. Check the merchant account and payment settings.");
  }

  return payload as T;
}

export function flutterwavePaymentOptions(currency: string): string {
  switch (currency.trim().toUpperCase()) {
    case "UGX":
      return "card, mobilemoneyuganda";
    case "KES":
      return "card, mpesa";
    case "TZS":
      return "card, mobilemoneytanzania";
    case "RWF":
      return "card, mobilemoneyrwanda";
    default:
      return "card";
  }
}

/**
 * Validate the merchant key with a read-only API request. No money is moved,
 * and the returned transaction data is deliberately discarded.
 */
export async function validateFlutterwaveSecretKey(secretKey: string): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const from = "2020-01-01";
  const url = new URL(API_BASE + "/transactions");
  url.searchParams.set("from", from);
  url.searchParams.set("to", today);
  url.searchParams.set("page", "1");

  await requestJson<FlutterwaveEnvelope<unknown>>(url.toString(), secretKey, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
}

export async function createFlutterwaveCheckout(input: {
  secretKey: string;
  merchantReference: string;
  amount: number;
  currency: string;
  redirectUrl: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  description: string;
}): Promise<string> {
  const currency = input.currency.trim().toUpperCase();
  const body = {
    tx_ref: input.merchantReference,
    amount: input.amount.toFixed(2),
    currency,
    redirect_url: input.redirectUrl,
    customer: {
      email: input.customerEmail || undefined,
      name: input.customerName.slice(0, 120),
      phonenumber: input.customerPhone || undefined,
    },
    payment_options: flutterwavePaymentOptions(currency),
    customizations: {
      title: "XiAV secure checkout",
      description: input.description.slice(0, 120),
      logo: "https://xiav.business/xiav-primary-logo.webp",
    },
    meta: { platform: "xiav" },
  };

  const result = await requestJson<FlutterwaveEnvelope<{ link?: string }>>(
    API_BASE + "/payments",
    input.secretKey,
    { method: "POST", body: JSON.stringify(body) },
  );
  const link = result.data?.link;
  if (typeof link !== "string") {
    throw new Error("Flutterwave did not return a hosted checkout link.");
  }

  let parsed: URL;
  try {
    parsed = new URL(link);
  } catch {
    throw new Error("Flutterwave returned an invalid checkout address.");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "checkout.flutterwave.com") {
    throw new Error("Flutterwave returned an unexpected checkout address.");
  }
  return parsed.toString();
}

export async function getFlutterwaveTransaction(input: {
  secretKey: string;
  transactionId: string;
}): Promise<FlutterwaveVerifiedTransaction> {
  if (!/^\d{1,24}$/.test(input.transactionId)) {
    throw new Error("The Flutterwave transaction ID is invalid.");
  }
  const result = await requestJson<FlutterwaveEnvelope<FlutterwaveVerifiedTransaction>>(
    API_BASE + "/transactions/" + encodeURIComponent(input.transactionId) + "/verify",
    input.secretKey,
    { method: "GET" },
  );
  if (!result.data || String(result.data.id) !== input.transactionId) {
    throw new Error("Flutterwave could not verify this transaction ID.");
  }
  return result.data;
}
