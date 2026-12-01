"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export type UpdateOrderStatusState = {
  error?: string;
  success?: string;
};

const orderStatuses = [
  "pending",
  "confirmed",
  "processing",
  "ready",
  "dispatched",
  "delivered",
  "cancelled"
];

const managerRoles = ["owner", "admin", "manager"];
const operatorRoles = [...managerRoles, "staff"];

export async function updateOrderStatusAction(
  _previousState: UpdateOrderStatusState,
  formData: FormData
): Promise<UpdateOrderStatusState> {
  const orderId = String(formData.get("order_id") ?? "").trim();
  const nextStatus = String(formData.get("status") ?? "").trim();
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(orderId)) return { error: "The order reference is invalid." };
  if (!orderStatuses.includes(nextStatus)) return { error: "Choose a valid next status." };

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) return { error: "Your session has expired. Sign in again." };
  if (membership.error || !membership.workspace) {
    return { error: "Your business workspace could not be verified. Refresh and retry." };
  }
  if (!operatorRoles.includes(membership.workspace.role)) {
    return { error: "Your workspace role is read-only for order fulfilment." };
  }
  if (nextStatus === "cancelled" && !managerRoles.includes(membership.workspace.role)) {
    return { error: "Only an owner, admin, or manager can cancel an order." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ status: nextStatus })
    .eq("id", orderId)
    .eq("organisation_id", membership.workspace.id)
    .select("id, status")
    .maybeSingle();

  if (error) {
    if (error.message.toLowerCase().includes("transition")) {
      return { error: "That status change is not allowed. Refresh the order and choose its next available step." };
    }
    return { error: "The order status could not be updated. Check your permissions and try again." };
  }
  if (!data) return { error: "The order was not found in this workspace." };

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/");
  return { success: `Order updated to ${data.status.replaceAll("_", " ")}.` };
}
