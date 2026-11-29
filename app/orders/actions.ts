"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type OrderLineInput = { product_id: string; quantity: number };

export async function createOrder(formData: FormData) {
  const customerRaw = String(formData.get("customerId") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const requestKey = String(formData.get("requestKey") ?? "").trim();
  const linesRaw = String(formData.get("lines") ?? "");

  if (!uuidPattern.test(requestKey) || notes.length > 4000 || linesRaw.length > 20000) {
    redirect("/orders?error=details");
  }

  let parsedLines: unknown;
  try {
    parsedLines = JSON.parse(linesRaw);
  } catch {
    redirect("/orders?error=details");
  }

  if (!Array.isArray(parsedLines) || parsedLines.length < 1 || parsedLines.length > 50) {
    redirect("/orders?error=lines");
  }

  const lines: OrderLineInput[] = [];
  for (const value of parsedLines) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      redirect("/orders?error=lines");
    }
    const candidate = value as Record<string, unknown>;
    const productId = typeof candidate.product_id === "string" ? candidate.product_id : "";
    const quantity = typeof candidate.quantity === "number" ? candidate.quantity : Number(candidate.quantity);

    if (!uuidPattern.test(productId) || !Number.isFinite(quantity) ||
        quantity <= 0 || quantity > 1_000_000_000 || Math.round(quantity * 1000) !== quantity * 1000) {
      redirect("/orders?error=lines");
    }
    lines.push({ product_id: productId, quantity });
  }

  const customerId = customerRaw || null;
  if (customerId && !uuidPattern.test(customerId)) redirect("/orders?error=customer");

  const { supabase, userId, workspace, role } = await getWorkspaceContext();
  if (!userId || !workspace) redirect("/login");
  if (!["owner", "admin", "manager", "staff"].includes(role ?? "")) {
    redirect("/orders?error=permission");
  }

  const { data, error } = await supabase.rpc("create_order", {
    p_organization_id: workspace.id,
    p_request_key: requestKey,
    p_customer_id: customerId,
    p_lines: lines,
    p_notes: notes || null
  });

  if (error) {
    if (error.code === "42501") redirect("/orders?error=permission");
    if (error.code === "22023") {
      const message = error.message.toLowerCase();
      if (message.includes("customer")) redirect("/orders?error=customer");
      if (message.includes("product")) redirect("/orders?error=product");
      redirect("/orders?error=details");
    }
    console.error("XiAV order creation failed:", error.code, error.message);
    redirect("/orders?error=save");
  }

  const result = data && typeof data === "object" && !Array.isArray(data)
    ? data as Record<string, unknown>
    : null;
  const orderNumber = typeof result?.order_number === "string" ? result.order_number : "";

  revalidatePath("/orders");
  revalidatePath("/");
  revalidatePath("/inventory");
  redirect(orderNumber
    ? `/orders?created=1&order=${encodeURIComponent(orderNumber)}`
    : "/orders?created=1");
}
