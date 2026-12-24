"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";
import { isPublicToken } from "@/lib/tokens/public-access";

function publicClient() {
  const { url, publishableKey } = getSupabasePublicConfig();
  return createSupabaseClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function confirmBuyerReceived(token: string): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: "That tracking link is not valid." };
  }
  const { error } = await publicClient().rpc("buyer_confirm_receipt", { p_token: token });
  if (error) return { ok: false, message: "XiAV could not confirm this delivery. Try again." };
  return { ok: true, message: "Thank you. The shop can see that you received the order." };
}

export async function reportBuyerProblem(token: string, note: string): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: "That tracking link is not valid." };
  }
  const { error } = await publicClient().rpc("buyer_report_problem", { p_token: token, p_note: note });
  if (error) return { ok: false, message: error.message || "XiAV could not send that problem report." };
  return { ok: true, message: "The shop has been told about the problem." };
}

export async function riderMarkDelivery(token: string, status: "picked_up" | "delivered"): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured() || !isPublicToken(token)) {
    return { ok: false, message: "That delivery link is not valid." };
  }
  const { error } = await publicClient().rpc("rider_update_delivery", { p_token: token, p_status: status });
  if (error) return { ok: false, message: "XiAV could not update this delivery." };
  return { ok: true, message: status === "picked_up" ? "Marked as picked up." : "Marked as delivered." };
}

export async function supplierAnswerOrder(input: {
  token: string;
  action: "accept" | "decline";
  deliveryDate?: string;
  note?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured() || !isPublicToken(input.token)) {
    return { ok: false, message: "That supply link is not valid." };
  }
  const { error } = await publicClient().rpc("supplier_respond_purchase_order", {
    p_token: input.token,
    p_action: input.action,
    p_delivery_date: input.deliveryDate || null,
    p_note: input.note || null,
  });
  if (error) return { ok: false, message: error.message || "XiAV could not save that answer." };
  return {
    ok: true,
    message: input.action === "accept" ? "Thank you. The shop can see that you accepted." : "The shop can see that you declined.",
  };
}
