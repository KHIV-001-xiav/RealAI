"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { classifyBusinessCommand } from "@/lib/ai/command-intent";

export type AgentReply = { ok: boolean; message: string };

const INVENTORY_QUERY_PAGE_SIZE = 500;
const MAX_INVENTORY_REPORT_ROWS = 10_000;

function formatAmount(value: number, currency = "UGX"): string {
  const normalizedCurrency = currency.trim().toUpperCase() || "UGX";
  const formattedNumber = new Intl.NumberFormat("en-UG", {
    maximumFractionDigits: 0,
  }).format(value);

  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: normalizedCurrency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    // Keep the original currency code visible even if Intl does not recognise it.
    return normalizedCurrency + " " + formattedNumber;
  }
}

/**
 * First XiAV agent execution slice.
 * Supports authenticated, organisation-scoped read-only operational queries.
 * Mutations remain disabled until explicit confirmation and audit workflows exist.
 */
export async function runBusinessCommand(command: string): Promise<AgentReply> {
  const request = command.trim().toLowerCase();
  if (!request) return { ok: false, message: "Tell me what you want me to check." };

  const hasDateWindow = /\b(today|yesterday|this week|last week|this month|last month|this quarter|last quarter|this year|last year)\b/.test(request);
  const asksForOperationalReport = /\b(inventory|stock|product|reorder|order|sale|sales|revenue|income|customer|business|summary|brief|overview|report|transaction|transactions|payment|payments|sold|received|movement|activity|happened|happening)\b/.test(request);
  const dateOnlyRequest = /^(today|yesterday|this week|last week|this month|last month)$/.test(request);

  if (hasDateWindow && (asksForOperationalReport || dateOnlyRequest)) {
    return {
      ok: true,
      message: "Date-filtered reporting is not available yet. XiAV's inventory report shows current stock, the business snapshot shows all-time record counts, and the orders report shows up to the 10 latest records. I won't present those as today's sales or activity. Ask me to check current inventory, show the latest orders, or give an all-time business snapshot.",
    };
  }

  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database yet." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) {
    return { ok: false, message: "Your session has expired. Sign in again to use your AI team." };
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId);

  if (membershipError) {
    return { ok: false, message: "I couldn't load your business access. Refresh and try again." };
  }
  const organizationIds = (memberships ?? []).map((item) => item.organization_id);
  if (organizationIds.length === 0) {
    return { ok: true, message: "You don't have a business workspace yet. Create one first, then I can report on its operations." };
  }

  // AI may interpret natural-language read requests, but can select only a
  // fixed read-only intent. Provider errors fall back to deterministic rules.
  const aiIntent = await classifyBusinessCommand(command);
  const negatedInventory = /\b(don't|do not|never|not|without|stop|avoid)\b.{0,48}\b(inventory|stock|product|reorder)\b/i.test(command);
  const negatedOrders = /\b(don't|do not|never|not|without|stop|avoid)\b.{0,48}\b(orders?|sales?)\b/i.test(command);
  const negatedCustomers = /\b(don't|do not|never|not|without|stop|avoid)\b.{0,48}\b(customers?|clients?)\b/i.test(command);
  const hasAIIntent = aiIntent !== null;

  const negatedSummary = /\b(don't|do not|never|not|without|stop|avoid)\b.{0,48}\b(business|summary|brief|overview|report)\b/i.test(command);
  if (aiIntent === "unsupported") {
    return {
      ok: true,
      message: "I can't carry out that request yet. I can check current inventory, show the latest orders, count active customers, or give an all-time business snapshot. I won't change records without a separate confirmation workflow.",
    };
  }

  const wantsInventory = !negatedInventory && (hasAIIntent
    ? aiIntent === "inventory"
    : /inventory|stock|product|reorder|low.?stock/.test(request));
  const wantsOrders = !negatedOrders && (hasAIIntent
    ? aiIntent === "orders"
    : /order|sales/.test(request));
  const wantsCustomers = !negatedCustomers && (hasAIIntent
    ? aiIntent === "customers"
    : /\b(how many|count|number of|total|customer count|active customers?)\b/.test(request));
  const wantsSummary = !negatedSummary && (hasAIIntent
    ? aiIntent === "summary"
    : /business|summary|brief|overview|report/.test(request));

  if (wantsInventory) {
    const products: Array<{
      id: string;
      name: string;
      sku: string;
      unit: string;
      reorder_level: number | null;
    }> = [];

    for (let offset = 0; ; offset += INVENTORY_QUERY_PAGE_SIZE) {
      const { data: productPage, error } = await supabase
        .from("products")
        .select("id, name, sku, unit, reorder_level, selling_price")
        .in("organization_id", organizationIds)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + INVENTORY_QUERY_PAGE_SIZE - 1);
      if (error) {
        return { ok: false, message: "I couldn't read your inventory. Check your workspace access and try again." };
      }

      const page = productPage ?? [];
      products.push(...page);
      if (products.length > MAX_INVENTORY_REPORT_ROWS) {
        return {
          ok: false,
          message: "This workspace has more than 10,000 active products. I won't give you a partial inventory report. A scalable stock-summary view is needed for businesses of this size.",
        };
      }
      if (page.length < INVENTORY_QUERY_PAGE_SIZE) break;
    }

    if (!products.length) {
      return { ok: true, message: "Your inventory is empty. Add products and record opening stock to start tracking quantities." };
    }

    const stockByProduct = new Map<string, number>();
    let movementCount = 0;
    for (let offset = 0; ; offset += INVENTORY_QUERY_PAGE_SIZE) {
      const { data: movementPage, error: movementError } = await supabase
        .from("stock_movements")
        .select("product_id, quantity_delta")
        .in("organization_id", organizationIds)
        .order("id", { ascending: true })
        .range(offset, offset + INVENTORY_QUERY_PAGE_SIZE - 1);
      if (movementError) {
        return { ok: false, message: "I found your products but couldn't calculate stock movements." };
      }

      const page = movementPage ?? [];
      movementCount += page.length;
      if (movementCount > MAX_INVENTORY_REPORT_ROWS) {
        return {
          ok: false,
          message: "This workspace has more than 10,000 stock movements. I won't calculate stock from a partial ledger. A scalable stock-summary view is needed for businesses of this size.",
        };
      }
      for (const movement of page) {
        stockByProduct.set(
          movement.product_id,
          (stockByProduct.get(movement.product_id) ?? 0) + Number(movement.quantity_delta),
        );
      }
      if (page.length < INVENTORY_QUERY_PAGE_SIZE) break;
    }

    const rows = products.map((product) => ({
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      quantity: stockByProduct.get(product.id) ?? 0,
      reorder: Number(product.reorder_level ?? 0),
    }));
    const low = rows.filter((row) => row.quantity <= row.reorder);
    const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);
    const details = rows.slice(0, 8).map((row) =>
      `• ${row.name} (${row.sku}): ${row.quantity} ${row.unit}${row.quantity <= row.reorder ? " — LOW STOCK" : ""}`
    ).join("\n");
    return {
      ok: true,
      message: `Inventory report: ${rows.length} active product(s), ${totalUnits} total units across them. ${low.length} product(s) are at or below their reorder level.\n\n${details}${rows.length > 8 ? `\n…and ${rows.length - 8} more.` : ""}`,
    };
  }

  if (wantsOrders) {
    const { data, error } = await supabase
      .from("orders")
      .select("order_number, status, payment_status, total_amount, currency, created_at")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { ok: false, message: "I couldn't read your orders. Try again in a moment." };
    const orders = data ?? [];
    const totalsByCurrency = new Map<string, number>();
    for (const order of orders) {
      const currency = typeof order.currency === "string" && order.currency.trim()
        ? order.currency.trim().toUpperCase()
        : "UNK";
      totalsByCurrency.set(
        currency,
        (totalsByCurrency.get(currency) ?? 0) + Number(order.total_amount),
      );
    }
    const currencyTotals = Array.from(totalsByCurrency.entries())
      .map(([currency, amount]) => formatAmount(amount, currency))
      .join(" · ");
    const detail = orders.slice(0, 6)
      .map((order) => "• " + order.order_number + ": " + order.status + ", " +
        order.payment_status + ", " + formatAmount(Number(order.total_amount), order.currency))
      .join("\n");
    const isSalesRequest = /\bsales?\b/.test(request);
    const salesNote = isSalesRequest
      ? " This is an order-value summary, not a verified paid-sales total."
      : "";

    return {
      ok: true,
      message: orders.length
        ? "Latest order records: " + orders.length + " shown. Combined order value by currency: " +
          currencyTotals + "." + salesNote + "\n\n" + detail
        : isSalesRequest
          ? "There are no order records in your workspace yet. Verified paid-sales reporting is not available in this version."
          : "There are no orders in your workspace yet.",
    };
  }

  if (wantsCustomers) {
    const { count, error } = await supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .in("organization_id", organizationIds)
      .eq("is_active", true);
    if (error) return { ok: false, message: "I couldn't read your customer records." };
    return { ok: true, message: `You have ${count ?? 0} active customer record(s) across your business workspace(s).` };
  }

  if (wantsSummary) {
    const [productResult, orderResult, customerResult] = await Promise.all([
      supabase.from("products").select("id", { count: "exact", head: true }).in("organization_id", organizationIds).eq("is_active", true),
      supabase.from("orders").select("id", { count: "exact", head: true }).in("organization_id", organizationIds),
      supabase.from("customers").select("id", { count: "exact", head: true }).in("organization_id", organizationIds).eq("is_active", true),
    ]);
    if (productResult.error || orderResult.error || customerResult.error) {
      return { ok: false, message: "I couldn't complete your business summary. Please try again." };
    }
    return {
      ok: true,
      message: `Your business snapshot: ${organizationIds.length} workspace(s), ${productResult.count ?? 0} active product(s), ${customerResult.count ?? 0} active customer(s), and ${orderResult.count ?? 0} order(s). Ask me about inventory, customers, or orders for more detail.`,
    };
  }

  return {
    ok: true,
    message: "I can currently check inventory and low stock, summarise orders and sales, count active customers, or give a business snapshot. I won't change records without a separate confirmation workflow.",
  };
}


export type CustomerCreationInput = {
  organizationId: string;
  name: string;
  businessName?: string;
  phone?: string;
  email?: string;
};

/**
 * Creates a customer only after an explicit owner action in the UI.
 * Authentication, membership, role, and field validation are repeated here;
 * client-supplied workspace IDs are never trusted on their own.
 */
export async function createCustomerWithApproval(
  input: CustomerCreationInput,
): Promise<AgentReply> {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Customer details are missing. Please prepare the record again." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database." };
  }

  const organizationId = typeof input.organizationId === "string" ? input.organizationId.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const businessName = typeof input.businessName === "string" ? input.businessName.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";

  if (!organizationId || name.length < 1 || name.length > 160) {
    return { ok: false, message: "A valid business workspace and customer name are required." };
  }
  if (businessName.length > 160 || phone.length > 40 || email.length > 254) {
    return { ok: false, message: "One of the customer details is too long. Please review the fields." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "That email address doesn't look valid. Correct it before saving." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) {
    return { ok: false, message: "Your session has expired. Sign in again before adding a customer." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { ok: false, message: "You don't have access to that business workspace." };
  }

  const permittedRoles = ["owner", "admin", "manager", "staff"];
  if (!permittedRoles.includes(membership.role)) {
    return { ok: false, message: "Your workspace role does not allow customer creation." };
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      organization_id: organizationId,
      name,
      business_name: businessName || null,
      phone: phone || null,
      email: email || null,
      is_active: true,
    })
    .select("id,name")
    .single();

  if (error || !data) {
    return { ok: false, message: "XiAV couldn't save that customer. No customer was confirmed as created." };
  }

  return { ok: true, message: `Customer created: ${data.name}. The record is saved in the selected business workspace.` };
}


export type StockReceiptInput = {
  productId: string;
  quantity: number;
  note?: string;
};

/**
 * Records stock that has already been physically received.
 * It appends a positive stock movement and never creates a purchase order.
 */
export async function recordReceivedStockWithApproval(
  input: StockReceiptInput,
): Promise<AgentReply> {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Stock receipt details are missing. Please prepare the receipt again." };
  }

  const productId = typeof input.productId === "string" ? input.productId.trim() : "";
  const quantity = Number(input.quantity);
  const note = typeof input.note === "string" ? input.note.trim() : "";

  if (!productId || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
    return { ok: false, message: "Enter a valid positive quantity before recording received stock." };
  }
  if (note.length > 1000) {
    return { ok: false, message: "The stock receipt note is too long." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) {
    return { ok: false, message: "Your session has expired. Sign in again before recording stock." };
  }

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id,organization_id,name,unit,is_active")
    .eq("id", productId)
    .maybeSingle();

  if (productError || !product || !product.is_active) {
    return { ok: false, message: "That active product could not be found in your authorised workspaces." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", product.organization_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { ok: false, message: "You don't have access to the workspace that owns this product." };
  }

  const permittedRoles = ["owner", "admin", "manager", "staff"];
  if (!permittedRoles.includes(membership.role)) {
    return { ok: false, message: "Your workspace role does not allow stock receipt recording." };
  }

  const { error: movementError } = await supabase
    .from("stock_movements")
    .insert({
      organization_id: product.organization_id,
      product_id: product.id,
      movement_type: "purchase",
      quantity_delta: quantity,
      note: note || "Received stock recorded in XiAV after user approval.",
      recorded_by: userId,
    });

  if (movementError) {
    return { ok: false, message: "XiAV could not record the stock receipt. The inventory ledger was not confirmed as updated." };
  }

  return {
    ok: true,
    message: `Recorded ${quantity} ${product.unit} received for ${product.name}. The stock movement has been added to the inventory ledger.`,
  };
}


export type ProductCreationInput = {
  organizationId: string;
  sku: string;
  name: string;
  category?: string;
  unit?: string;
  costPrice?: number | null;
  sellingPrice: number;
  reorderLevel?: number;
};

/** Create a product after the owner/admin/manager explicitly submits the form. */
export async function createProductWithApproval(
  input: ProductCreationInput,
): Promise<AgentReply> {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Product details are missing." };
  }
  const organizationId = typeof input.organizationId === "string" ? input.organizationId.trim() : "";
  const sku = typeof input.sku === "string" ? input.sku.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const category = typeof input.category === "string" ? input.category.trim() : "";
  const unit = typeof input.unit === "string" && input.unit.trim() ? input.unit.trim() : "unit";
  const sellingPrice = Number(input.sellingPrice);
  const costPrice = input.costPrice == null || input.costPrice === ("" as unknown as number) ? null : Number(input.costPrice);
  const reorderLevel = input.reorderLevel == null ? 0 : Number(input.reorderLevel);

  if (!organizationId || !name || name.length > 160 || !sku || sku.length > 80) {
    return { ok: false, message: "Enter a business workspace, product name and SKU." };
  }
  if (category.length > 100 || unit.length > 24) {
    return { ok: false, message: "Category or unit is too long." };
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0 ||
      (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
      !Number.isFinite(reorderLevel) || reorderLevel < 0) {
    return { ok: false, message: "Prices and reorder level must be valid non-negative numbers." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) {
    return { ok: false, message: "Your session has expired. Sign in again before adding a product." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { ok: false, message: "You don't have access to that business workspace." };
  }
  if (!["owner", "admin", "manager"].includes(membership.role)) {
    return { ok: false, message: "Only workspace owners, admins or managers can add products." };
  }

  const { data, error } = await supabase
    .from("products")
    .insert({
      organization_id: organizationId,
      sku,
      name,
      category: category || null,
      unit,
      cost_price: costPrice,
      selling_price: sellingPrice,
      reorder_level: reorderLevel,
      is_active: true,
    })
    .select("id,name,sku")
    .single();

  if (error || !data) {
    return { ok: false, message: "XiAV could not save the product. Check that its SKU is not already in use." };
  }
  return { ok: true, message: `Product added: ${data.name} (SKU ${data.sku}).` };
}


export type OrderCreationInput = {
  organizationId: string;
  requestKey: string;
  customerId?: string | null;
  notes?: string;
  lines: Array<{ productId: string; quantity: number }>;
};

export type OrderCreationResult = AgentReply & {
  orderId?: string;
  orderNumber?: string;
  totalAmount?: number;
  currency?: string;
  created?: boolean;
};

/**
 * Creates a draft order and all order lines through the existing database
 * transaction. The RPC revalidates workspace membership, customer/product
 * ownership, prices, line counts and quantities inside PostgreSQL.
 */
export async function createOrderWithApproval(
  input: OrderCreationInput,
): Promise<OrderCreationResult> {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Order details are missing." };
  }

  const organizationId = typeof input.organizationId === "string" ? input.organizationId.trim() : "";
  const requestKey = typeof input.requestKey === "string" ? input.requestKey.trim() : "";
  const customerId = typeof input.customerId === "string" && input.customerId.trim()
    ? input.customerId.trim()
    : null;
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  const lines = Array.isArray(input.lines) ? input.lines : [];

  if (!organizationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    return { ok: false, message: "Choose a business workspace and try creating the order again." };
  }
  if (notes.length > 4000 || lines.length < 1 || lines.length > 50) {
    return { ok: false, message: "An order needs between 1 and 50 product lines. Notes must be 4,000 characters or fewer." };
  }

  const validatedLines: Array<{ product_id: string; quantity: number }> = [];
  for (const line of lines) {
    const productId = typeof line?.productId === "string" ? line.productId.trim() : "";
    const quantity = Number(line?.quantity);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000 ||
        Math.round(quantity * 1000) !== quantity * 1000) {
      return { ok: false, message: "Each order line needs a product and a positive quantity with no more than three decimal places." };
    }
    validatedLines.push({ product_id: productId, quantity });
  }

  if (!isSupabaseConfigured()) {
    return { ok: false, message: "XiAV is not connected to its business database." };
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) {
    return { ok: false, message: "Your session has expired. Sign in again before creating an order." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { ok: false, message: "You don't have access to that business workspace." };
  }
  if (!["owner", "admin", "manager", "staff"].includes(membership.role)) {
    return { ok: false, message: "Your workspace role does not allow order creation." };
  }

  const { data, error } = await supabase.rpc("create_order", {
    p_organization_id: organizationId,
    p_request_key: requestKey,
    p_customer_id: customerId,
    p_lines: validatedLines,
    p_notes: notes || null,
  });

  if (error || !data || typeof data !== "object") {
    return {
      ok: false,
      message: error?.message?.includes("permission")
        ? "Your workspace role does not allow this order."
        : error?.message?.includes("customer")
          ? "Choose an active customer from the selected workspace."
          : error?.message?.includes("product")
            ? "One of the selected products is not active in this workspace."
            : "XiAV could not create the order. Please review the details and try again.",
    };
  }

  const result = data as {
    order_id?: string;
    order_number?: string;
    total_amount?: number;
    currency?: string;
    created?: boolean;
    status?: string;
  };

  if (!result.order_id || !result.order_number) {
    return { ok: false, message: "The database did not return a confirmed order record." };
  }

  return {
    ok: true,
    orderId: result.order_id,
    orderNumber: result.order_number,
    totalAmount: Number(result.total_amount ?? 0),
    currency: result.currency ?? "UGX",
    created: result.created === true,
    message: result.created === false
      ? `Order ${result.order_number} was already submitted. XiAV returned the existing draft to prevent a duplicate.`
      : `Draft order ${result.order_number} was created successfully. You can review it in Orders.`,
  };
}
