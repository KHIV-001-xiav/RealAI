"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;

function isRetryableConnectionError(error: { message?: string; code?: string } | null | undefined): boolean {
  const diagnostic = [error?.message, error?.code].filter(Boolean).join(" ");
  return /fetch|network|timeout|connection|temporar|econn|enotfound|eai_again/i.test(diagnostic);
}

export type VoiceSaleResult = {
  ok: boolean;
  message: string;
  retryable?: boolean;
  orderNumber?: string;
  totalAmount?: number;
  currency?: string;
  alreadyRecorded?: boolean;
};

export async function recordVoiceSale(input: {
  organizationId: string;
  requestKey: string;
  productId: string;
  quantity: number;
  paymentStatus: "paid" | "unpaid";
}): Promise<VoiceSaleResult> {
  const organizationId = typeof input?.organizationId === "string" ? input.organizationId.trim() : "";
  const requestKey = typeof input?.requestKey === "string" ? input.requestKey.trim() : "";
  const productId = typeof input?.productId === "string" ? input.productId.trim() : "";
  const quantity = Number(input?.quantity);
  const paymentStatus = input?.paymentStatus;

  if (!UUID_PATTERN.test(organizationId) || !UUID_PATTERN.test(requestKey) || !UUID_PATTERN.test(productId)) {
    return { ok: false, message: "The sale details are incomplete. Review the product and try again." };
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000 ||
      Math.round(quantity * 1000) !== quantity * 1000) {
    return { ok: false, message: "Enter a valid sale quantity with no more than three decimal places." };
  }
  if (paymentStatus !== "paid" && paymentStatus !== "unpaid") {
    return { ok: false, message: "Choose whether this sale was paid or is still unpaid." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database.", retryable: true };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || typeof userId !== "string") {
    const retryable = isRetryableConnectionError(authError);
    return {
      ok: false,
      retryable,
      message: retryable
        ? "Connection interrupted while checking your session. The approved sale is waiting on this device."
        : "Your session has expired. Sign in again before syncing this sale.",
    };
  }

  const [{ data: membership, error: membershipError }, { data: workspace, error: workspaceError }] = await Promise.all([
    supabase.from("organization_members").select("role")
      .eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
    supabase.from("organizations").select("is_archived")
      .eq("id", organizationId).maybeSingle(),
  ]);

  if (membershipError || workspaceError) {
    const retryable = isRetryableConnectionError(membershipError) || isRetryableConnectionError(workspaceError);
    return {
      ok: false,
      retryable,
      message: retryable
        ? "Connection interrupted while checking business access. The approved sale is waiting on this device."
        : "XiAV could not verify your business access. Retry after checking your connection.",
    };
  }
  if (!membership || workspace?.is_archived !== false) {
    return { ok: false, message: "You cannot record a sale in that business workspace." };
  }
  if (!["owner", "admin", "manager"].includes(membership.role)) {
    return { ok: false, message: "Only a business owner, admin or manager can approve and synchronise a sale." };
  }

  const { data, error } = await supabase.rpc("record_voice_sale", {
    p_organization_id: organizationId,
    p_request_key: requestKey,
    p_product_id: productId,
    p_quantity: quantity,
    p_payment_status: paymentStatus,
  });

  if (error || !data || typeof data !== "object") {
    const message = error?.message ?? "XiAV could not synchronise this sale.";
    const retryable = isRetryableConnectionError(error);
    return {
      ok: false,
      message: retryable
        ? "Connection interrupted. The approved sale is safely waiting on this device."
        : /stock/i.test(message)
          ? "There is not enough stock to complete this sale. Review inventory before retrying."
          : "XiAV could not record this sale. No completed sale was confirmed: " + message.slice(0, 180),
      retryable,
    };
  }

  const row = data as {
    order_number?: unknown;
    total_amount?: unknown;
    currency?: unknown;
    already_recorded?: unknown;
  };
  if (typeof row.order_number !== "string" || !row.order_number) {
    return { ok: false, message: "XiAV did not receive a confirmed order number. Check Orders before retrying." };
  }

  return {
    ok: true,
    orderNumber: row.order_number,
    totalAmount: Number(row.total_amount ?? 0),
    currency: typeof row.currency === "string" ? row.currency : "UGX",
    alreadyRecorded: row.already_recorded === true,
    message: row.already_recorded === true
      ? "This sale was already synchronised as " + row.order_number + ". No duplicate was created."
      : "Sale " + row.order_number + " was recorded. Inventory and the applicable cash-book record are updated.",
  };
}
