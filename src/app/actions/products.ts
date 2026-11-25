"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";
import { getCurrencyFractionDigits } from "@/lib/currency";

export type CreateProductState = {
  error?: string;
  success?: string;
};

const allowedUnits = ["piece", "kg", "g", "litre", "ml", "bag", "box", "pack", "crate", "tonne", "metre", "service"];

export async function createProductAction(
  _previousState: CreateProductState,
  formData: FormData
): Promise<CreateProductState> {
  const name = String(formData.get("name") ?? "").trim();
  const rawSku = String(formData.get("sku") ?? "").trim();
  const sku = rawSku ? rawSku.toUpperCase() : null;
  const description = String(formData.get("description") ?? "").trim();
  const unit = String(formData.get("unit") ?? "piece");
  const rawPrice = String(formData.get("selling_price") ?? "").trim();
  const rawReorderLevel = String(formData.get("reorder_level") ?? "0").trim();

  if (name.length < 1 || name.length > 180) {
    return { error: "Enter a product name between 1 and 180 characters." };
  }
  if (sku && !/^[A-Z0-9][A-Z0-9._/-]{0,79}$/.test(sku)) {
    return { error: "Use 1–80 letters, numbers, dots, hyphens, underscores, or slashes for the SKU." };
  }
  if (description.length > 1200) {
    return { error: "The description must be 1,200 characters or fewer." };
  }
  if (!allowedUnits.includes(unit)) {
    return { error: "Choose a supported product unit." };
  }
  if (!/^\d{1,11}(?:\.\d{1,3})?$/.test(rawReorderLevel)) {
    return { error: "Enter a reorder level with no more than 3 decimal places." };
  }
  const reorderLevel = Number(rawReorderLevel);
  if (!Number.isFinite(reorderLevel) || reorderLevel < 0 || reorderLevel > 99999999999.999) {
    return { error: "The reorder level is outside the supported range." };
  }

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) return { error: "Your session has expired. Sign in again." };
  if (membership.error || !membership.workspace) {
    return { error: "Your business workspace could not be verified. Refresh the page and retry." };
  }
  if (!["owner", "admin", "manager"].includes(membership.workspace.role)) {
    return { error: "Only workspace owners, admins, and managers can add products." };
  }

  let sellingPriceMinor: number | null = null;
  if (rawPrice) {
    const fractionDigits = getCurrencyFractionDigits(membership.workspace.base_currency);
    const pricePattern = fractionDigits === 0
      ? /^\d{1,12}$/
      : new RegExp(`^\\d{1,12}(?:\\.\\d{1,${fractionDigits}})?$`);
    if (!pricePattern.test(rawPrice)) {
      return { error: `Enter a valid ${membership.workspace.base_currency} price with no more than ${fractionDigits} decimal places.` };
    }
    const amount = Number(rawPrice);
    const multiplier = 10 ** fractionDigits;
    const minorAmount = Math.round(amount * multiplier);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(minorAmount)) {
      return { error: "The selling price is outside the supported range." };
    }
    sellingPriceMinor = minorAmount;
  }

  const supabase = await createClient();
  const { error } = await supabase.from("products").insert({
    organisation_id: membership.workspace.id,
    sku,
    name,
    description: description || null,
    unit,
    selling_price_minor: sellingPriceMinor,
    reorder_level: reorderLevel
  });

  if (error) {
    if (error.code === "23505") return { error: "That SKU is already in use in this workspace." };
    return { error: "The product could not be saved. Check the database schema and your workspace permissions." };
  }

  revalidatePath("/products");
  revalidatePath("/inventory");
  return { success: "Product saved to your business catalogue." };
}
