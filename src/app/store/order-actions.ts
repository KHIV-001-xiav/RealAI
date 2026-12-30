"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";

export type StorefrontRequestLineInput = {
  productId: string;
  quantity: number;
};

export type StorefrontRequestResult = {
  ok: boolean;
  message: string;
  requestNumber?: string;
};

/**
 * Public customer request submission.
 * This deliberately uses a fresh anon client, not the visitor's dashboard
 * session and never a service-role key. PostgreSQL validates the published
 * store, active products, current prices and rate limits inside one function.
 */
export async function createStorefrontOrderRequest(input: {
  storeSlug: string;
  requestKey: string;
  customerName: string;
  customerPhone: string;
  customerNote?: string;
  lines: StorefrontRequestLineInput[];
}): Promise<StorefrontRequestResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "This store is temporarily unable to receive online requests." };
  }
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Your order request details are missing." };
  }

  const storeSlug = typeof input.storeSlug === "string" ? input.storeSlug.trim().toLowerCase() : "";
  const requestKey = typeof input.requestKey === "string" ? input.requestKey.trim() : "";
  const customerName = typeof input.customerName === "string" ? input.customerName.trim() : "";
  const customerPhone = typeof input.customerPhone === "string"
    ? input.customerPhone.replace(/[^0-9]/g, "")
    : "";
  const customerNote = typeof input.customerNote === "string" ? input.customerNote.trim() : "";
  const lines = Array.isArray(input.lines) ? input.lines : [];

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(storeSlug) || storeSlug.length > 80) {
    return { ok: false, message: "This store address is invalid. Refresh the page and try again." };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    return { ok: false, message: "Please retry your request. XiAV could not validate its reference." };
  }
  if (customerName.length < 2 || customerName.length > 120) {
    return { ok: false, message: "Enter your name (2 to 120 characters)." };
  }
  if (customerPhone.length < 8 || customerPhone.length > 15) {
    return { ok: false, message: "Enter a valid phone number including your country code." };
  }
  if (customerNote.length > 1000 || lines.length < 1 || lines.length > 50) {
    return { ok: false, message: "Your note is too long or your product selection is invalid." };
  }
  const seenProducts = new Set<string>();
  for (const line of lines) {
    if (!line || typeof line.productId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(line.productId) ||
        !Number.isFinite(line.quantity) || line.quantity <= 0 || line.quantity > 1_000_000 ||
        Math.round(line.quantity * 1000) !== line.quantity * 1000 ||
        seenProducts.has(line.productId)) {
      return { ok: false, message: "Review the selected products and quantities, then try again." };
    }
    seenProducts.add(line.productId);
  }

  try {
    const { url, publishableKey } = getSupabasePublicConfig();
    const supabase = createSupabaseClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data, error } = await supabase.rpc("submit_storefront_order_request", {
      p_store_slug: storeSlug,
      p_request_key: requestKey,
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_customer_note: customerNote,
      p_lines: lines.map((line) => ({
        product_id: line.productId,
        quantity: line.quantity,
      })),
    });

    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes("too many requests")) {
        return { ok: false, message: "Too many requests were sent from this phone recently. Please try again later." };
      }
      if (message.includes("receiving many requests")) {
        return { ok: false, message: "This store is receiving many requests. Please try again in a few minutes." };
      }
      if (message.includes("no longer available")) {
        return { ok: false, message: "One of those products is no longer available. Refresh the catalogue and try again." };
      }
      if (message.includes("marketplace-seller-verification-required")) {
        return { ok: false, message: "This business is completing XiAV seller verification and cannot receive marketplace orders yet." };
      }
      if (message.includes("not available for orders")) {
        return { ok: false, message: "This storefront is not currently accepting online requests." };
      }
      return { ok: false, message: "XiAV could not submit your request. Please check your details and try again." };
    }

    const result = data as { request_number?: string } | null;
    if (!result?.request_number) {
      return { ok: false, message: "XiAV did not receive a request reference. Please try again." };
    }

    return {
      ok: true,
      requestNumber: result.request_number,
      message: "Your request has been sent to the business. They will review it and contact you to confirm availability and the final price.",
    };
  } catch {
    return { ok: false, message: "The store is temporarily unavailable. Please try again shortly." };
  }
}
