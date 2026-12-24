"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";
import { isPublicToken } from "@/lib/tokens/public-access";
import { getPublicPageMessages } from "@/lib/i18n/server";

function publicClient() {
  const { url, publishableKey } = getSupabasePublicConfig();
  return createSupabaseClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function confirmBuyerReceived(token: string): Promise<{ ok: boolean; message: string }> {
  const { messages } = await getPublicPageMessages();
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: messages.public.invalidTrack };
  }
  const { error } = await publicClient().rpc("buyer_confirm_receipt", { p_token: token });
  if (error) return { ok: false, message: messages.public.confirmFailed };
  return { ok: true, message: messages.public.thanksShop };
}

export async function reportBuyerProblem(token: string, note: string): Promise<{ ok: boolean; message: string }> {
  const { messages } = await getPublicPageMessages();
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: messages.public.invalidTrack };
  }
  const { error } = await publicClient().rpc("buyer_report_problem", { p_token: token, p_note: note });
  if (error) return { ok: false, message: messages.public.problemFailed };
  return { ok: true, message: messages.public.problemSent };
}

export async function riderMarkDelivery(token: string, status: "picked_up" | "delivered"): Promise<{ ok: boolean; message: string }> {
  const { messages } = await getPublicPageMessages();
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: messages.public.invalidDelivery };
  }
  const { error } = await publicClient().rpc("rider_update_delivery", { p_token: token, p_status: status });
  if (error) return { ok: false, message: messages.public.deliveryFailed };
  return { ok: true, message: status === "picked_up" ? messages.public.markedPickup : messages.public.markedDelivered };
}

export async function supplierAnswerOrder(input: {
  token: string;
  action: "accept" | "decline";
  deliveryDate?: string;
  note?: string;
}): Promise<{ ok: boolean; message: string }> {
  const { messages } = await getPublicPageMessages();
  if (!isSupabaseConfigured() || !isPublicToken(input.token)) {
    return { ok: false, message: messages.public.invalidSupply };
  }
  const { error } = await publicClient().rpc("supplier_respond_purchase_order", {
    p_token: input.token,
    p_action: input.action,
    p_delivery_date: input.deliveryDate || null,
    p_note: input.note || null,
  });
  if (error) return { ok: false, message: messages.public.supplyFailed };
  return {
    ok: true,
    message: input.action === "accept" ? messages.public.supplyAccepted : messages.public.supplyDeclined,
  };
}
