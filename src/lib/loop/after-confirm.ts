import type { SupabaseClient } from "@supabase/supabase-js";

export async function afterOrderConfirmed(input: {
  supabase: SupabaseClient;
  organizationId: string;
  orderId: string;
}): Promise<{ receiptToken?: string; trackToken?: string; receiptNumber?: string }> {
  const links = await input.supabase.rpc("ensure_order_public_links", { p_order_id: input.orderId });
  await input.supabase.rpc("draft_low_stock_purchase_orders", { p_organization_id: input.organizationId });
  await input.supabase.rpc("complete_due_buyer_orders", { p_organization_id: input.organizationId });
  await input.supabase.rpc("mark_overdue_purchase_orders", { p_organization_id: input.organizationId });

  const data = links.data as { receipt_token?: string; track_token?: string; receipt_number?: string } | null;
  if (data?.receipt_token) {
    await input.supabase
      .from("orders")
      .update({ receipt_sent_at: new Date().toISOString() })
      .eq("id", input.orderId)
      .eq("organization_id", input.organizationId);
    await input.supabase.from("shop_activity").insert({
      organization_id: input.organizationId,
      kind: "xiav_did",
      title: "Receipt prepared",
      detail: "A receipt and buyer tracking link are ready to share.",
      href: "/dashboard/orders",
      resource_type: "order",
      resource_id: input.orderId,
    });
  }
  return {
    receiptToken: data?.receipt_token,
    trackToken: data?.track_token,
    receiptNumber: data?.receipt_number,
  };
}

export async function runShopHousekeeping(
  supabase: SupabaseClient,
  organizationIds: string[],
): Promise<void> {
  for (const organizationId of organizationIds) {
    await supabase.rpc("complete_due_buyer_orders", { p_organization_id: organizationId });
    await supabase.rpc("mark_overdue_purchase_orders", { p_organization_id: organizationId });
    await supabase.rpc("draft_low_stock_purchase_orders", { p_organization_id: organizationId });
  }
}
