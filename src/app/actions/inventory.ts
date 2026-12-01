"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export type CreateMovementState = {
  error?: string;
  success?: string;
};

const movementTypes = ["opening", "purchase", "sale", "return", "correction", "transfer_in", "transfer_out"];

export async function createInventoryMovementAction(
  _previousState: CreateMovementState,
  formData: FormData
): Promise<CreateMovementState> {
  const productId = String(formData.get("product_id") ?? "").trim();
  const movementType = String(formData.get("movement_type") ?? "");
  const rawQuantity = String(formData.get("quantity") ?? "").trim();
  const reference = String(formData.get("reference") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) {
    return { error: "Choose a valid product." };
  }
  if (!movementTypes.includes(movementType)) {
    return { error: "Choose a supported stock movement type." };
  }
  const quantityPattern = movementType === "correction"
    ? /^-?\d{1,11}(?:\.\d{1,3})?$/
    : /^\d{1,11}(?:\.\d{1,3})?$/;
  if (!quantityPattern.test(rawQuantity)) {
    return { error: movementType === "correction"
      ? "Enter a non-zero correction quantity with no more than 3 decimal places."
      : "Enter a positive quantity with no more than 3 decimal places." };
  }
  const quantity = Number(rawQuantity);
  if (!Number.isFinite(quantity) || quantity === 0 || Math.abs(quantity) > 99999999999.999) {
    return { error: "The quantity is outside the supported range." };
  }
  if (movementType !== "correction" && quantity < 0) {
    return { error: "Enter a positive quantity. XiAV signs sales and outgoing transfers automatically." };
  }
  if (reference.length > 120) return { error: "The reference must be 120 characters or fewer." };
  if (note.length > 800) return { error: "The note must be 800 characters or fewer." };

  const membership = await getActiveWorkspace();
  if (!membership.authenticated || !membership.user_id) {
    return { error: "Your session has expired. Sign in again." };
  }
  if (membership.error || !membership.workspace) {
    return { error: "Your business workspace could not be verified. Refresh the page and retry." };
  }
  if (!["owner", "admin", "manager", "staff"].includes(membership.workspace.role)) {
    return { error: "Your workspace role is read-only for inventory movements." };
  }

  const supabase = await createClient();
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id")
    .eq("id", productId)
    .eq("organisation_id", membership.workspace.id)
    .eq("is_active", true)
    .maybeSingle();

  if (productError || !product) {
    return { error: "That product is unavailable in this workspace. Refresh and choose an active product." };
  }

  const quantityDelta = movementType === "correction"
    ? quantity
    : movementType === "sale" || movementType === "transfer_out"
      ? -quantity
      : quantity;

  const { error } = await supabase.from("stock_movements").insert({
    organisation_id: membership.workspace.id,
    product_id: product.id,
    movement_type: movementType,
    quantity_delta: quantityDelta,
    reference: reference || null,
    note: note || null,
    actor_id: membership.user_id
  });

  if (error) {
    return { error: "The stock movement could not be recorded. Check the schema and your workspace permissions." };
  }

  revalidatePath("/inventory");
  return { success: "Stock movement recorded in the inventory ledger." };
}
