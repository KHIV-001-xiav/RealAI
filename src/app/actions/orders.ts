"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export type CreateOrderState = {
  error?: string;
  success?: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const quantityPattern = /^\d{1,11}(?:\.\d{1,3})?$/;

export async function createOrderAction(
  _previousState: CreateOrderState,
  formData: FormData
): Promise<CreateOrderState> {
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const rawItems = String(formData.get("items") ?? "");

  if (!uuidPattern.test(customerId)) {
    return { error: "Choose a customer from this workspace." };
  }
  if (!rawItems || rawItems.length > 12000) {
    return { error: "Add between 1 and 50 product lines to this order." };
  }

  let parsedItems: unknown;
  try {
    parsedItems = JSON.parse(rawItems);
  } catch {
    return { error: "The order items could not be read. Review the product lines and try again." };
  }

  if (!Array.isArray(parsedItems) || parsedItems.length < 1 || parsedItems.length > 50) {
    return { error: "An order must contain between 1 and 50 product lines." };
  }

  const items: Array<{ product_id: string; quantity: number }> = [];
  for (const item of parsedItems) {
    if (!item || typeof item !== "object" || !("product_id" in item) || !("quantity" in item)) {
      return { error: "One of the order lines is incomplete." };
    }

    const productId = String(item.product_id ?? "");
    const rawQuantity = String(item.quantity ?? "");
    if (!uuidPattern.test(productId) || !quantityPattern.test(rawQuantity)) {
      return { error: "Each line needs a valid product and a positive quantity of up to 3 decimal places." };
    }

    const quantity = Number(rawQuantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99999999999.999) {
      return { error: "One of the quantities is outside the supported range." };
    }
    items.push({ product_id: productId, quantity });
  }

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) return { error: "Your session has expired. Sign in again." };
  if (membership.error || !membership.workspace) {
    return { error: "Your business workspace could not be verified. Refresh the page and retry." };
  }
  if (!["owner", "admin", "manager", "staff"].includes(membership.workspace.role)) {
    return { error: "Your current workspace role cannot create orders." };
  }

  const supabase = await createClient();
  const { data: orderId, error } = await supabase.rpc("create_order_with_items", {
    p_customer_id: customerId,
    p_items: items
  });

  if (error || !orderId) {
    const message = error?.message ?? "";
    if (message.includes("selling price")) {
      return { error: "Every product needs a selling price in the product catalogue before it can be ordered." };
    }
    if (message.includes("customer")) {
      return { error: "The selected customer is no longer available in this workspace." };
    }
    if (message.includes("product")) {
      return { error: "One of the selected products is unavailable. Refresh the catalogue and try again." };
    }
    return { error: "The order could not be created. Check the workspace schema and permissions, then retry." };
  }

  revalidatePath("/orders");
  revalidatePath("/");
  return { success: `Order created successfully. Reference: ${String(orderId).slice(0, 8).toUpperCase()}.` };
}
