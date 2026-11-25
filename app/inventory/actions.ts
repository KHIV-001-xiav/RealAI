"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export async function createProduct(formData: FormData) {
  const sku = String(formData.get("sku") ?? "").trim().toUpperCase();
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const unit = String(formData.get("unit") ?? "unit").trim();
  const costRaw = String(formData.get("costPrice") ?? "").trim();
  const sellingRaw = String(formData.get("sellingPrice") ?? "0").trim();
  const reorderRaw = String(formData.get("reorderLevel") ?? "0").trim();

  const costPrice = costRaw ? Number(costRaw) : null;
  const sellingPrice = Number(sellingRaw);
  const reorderLevel = Number(reorderRaw);

  if (!sku || sku.length > 80 || !name || name.length > 180 ||
      category.length > 100 || !unit || unit.length > 24 ||
      (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
      !Number.isFinite(sellingPrice) || sellingPrice < 0 ||
      !Number.isFinite(reorderLevel) || reorderLevel < 0) {
    redirect("/inventory?error=details");
  }

  const { supabase, userId, workspace, role } = await getWorkspaceContext();
  if (!userId || !workspace) redirect("/login");
  if (!["owner", "admin", "manager"].includes(role ?? "")) {
    redirect("/inventory?error=permission");
  }

  const { error } = await supabase.from("products").insert({
    organization_id: workspace.id,
    sku,
    name,
    category: category || null,
    unit,
    cost_price: costPrice,
    selling_price: sellingPrice,
    reorder_level: reorderLevel
  });

  if (error) {
    console.error("XiAV product creation failed:", error.message);
    redirect("/inventory?error=save");
  }

  revalidatePath("/inventory");
  revalidatePath("/");
  redirect("/inventory?productCreated=1");
}

const inboundMovementTypes = ["opening_balance", "purchase", "return", "transfer_in"] as const;

export async function recordStockReceipt(formData: FormData) {
  const productId = String(formData.get("productId") ?? "").trim();
  const quantity = Number(formData.get("quantity"));
  const movementType = String(formData.get("movementType") ?? "purchase");
  const note = String(formData.get("note") ?? "").trim();

  if (!productId || !Number.isFinite(quantity) || quantity <= 0 ||
      quantity > 1_000_000_000 || note.length > 1000 ||
      !inboundMovementTypes.includes(movementType as (typeof inboundMovementTypes)[number])) {
    redirect("/inventory?error=stockDetails");
  }

  const { supabase, userId, workspace, role } = await getWorkspaceContext();
  if (!userId || !workspace) redirect("/login");
  if (!["owner", "admin", "manager", "staff"].includes(role ?? "")) {
    redirect("/inventory?error=permission");
  }

  // Confirm the product belongs to this workspace before recording its stock.
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id")
    .eq("id", productId)
    .eq("organization_id", workspace.id)
    .maybeSingle();

  if (productError || !product) redirect("/inventory?error=product");

  const { error } = await supabase.from("stock_movements").insert({
    organization_id: workspace.id,
    product_id: productId,
    movement_type: movementType,
    quantity_delta: quantity,
    note: note || null,
    recorded_by: userId
  });

  if (error) {
    console.error("XiAV stock receipt failed:", error.message);
    redirect("/inventory?error=stockSave");
  }

  revalidatePath("/inventory");
  revalidatePath("/");
  redirect("/inventory?stockRecorded=1");
}
