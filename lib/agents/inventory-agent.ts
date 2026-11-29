import { getWorkspaceContext } from "@/lib/supabase/workspace";

type WorkspaceSupabase = Awaited<ReturnType<typeof getWorkspaceContext>>["supabase"];

type ProductRow = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  reorder_level: number | string;
};

type MovementRow = { product_id: string; order_id: string | null; movement_type: string; quantity_delta: number | string };
type OrderRow = { id: string; status: string };
type OrderItemRow = { order_id: string; product_id: string | null; quantity: number | string };

const PAGE_SIZE = 1000;
const MAX_MOVEMENT_ROWS = 10_000;
const MAX_OPEN_ORDERS = 500;
const MAX_ORDER_ITEM_ROWS = 5_000;

function quantity(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * The Inventory Agent is deliberately read-only.
 *
 * It derives stock from the append-only movement ledger and subtracts demand
 * from confirmed/processing orders for planning purposes. Draft orders are
 * excluded because they are not approved commitments. This does not reserve
 * stock or change any business record.
 */
export async function runInventoryAgent(
  supabase: WorkspaceSupabase,
  organizationId: string
) {
  const { data: productRows, error: productsError } = await supabase
    .from("products")
    .select("id,name,sku,unit,reorder_level")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(PAGE_SIZE);

  if (productsError) throw new Error("Inventory Agent could not read the product catalogue.");

  const products = (productRows ?? []) as ProductRow[];
  const productCatalogComplete = products.length < PAGE_SIZE;

  // Page through the immutable movement ledger so the stock calculation is
  // not silently limited to Supabase's default response page.
  const movements: MovementRow[] = [];
  let movementHistoryComplete = false;
  for (let offset = 0; offset < MAX_MOVEMENT_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("stock_movements")
      .select("product_id,order_id,movement_type,quantity_delta")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw new Error("Inventory Agent could not read the stock movement ledger.");
    const page = (data ?? []) as MovementRow[];
    movements.push(...page);
    if (page.length < PAGE_SIZE) {
      movementHistoryComplete = true;
      break;
    }
  }

  // Only confirmed and processing orders are treated as committed demand.
  // Draft orders are intentionally excluded from this planning calculation.
  const { data: orderRows, error: ordersError } = await supabase
    .from("orders")
    .select("id,status")
    .eq("organization_id", organizationId)
    .in("status", ["confirmed", "processing"])
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(MAX_OPEN_ORDERS);

  if (ordersError) throw new Error("Inventory Agent could not read confirmed business orders.");

  const openOrders = (orderRows ?? []) as OrderRow[];
  const openOrdersComplete = openOrders.length < MAX_OPEN_ORDERS;
  const openOrderIds = openOrders.map((order) => order.id);

  const orderItems: OrderItemRow[] = [];
  let orderItemsComplete = true;
  // Keep each IN filter small enough to avoid oversized PostgREST URLs.
  for (let index = 0; index < openOrderIds.length && orderItems.length < MAX_ORDER_ITEM_ROWS; index += 100) {
    const orderIdBatch = openOrderIds.slice(index, index + 100);
    let batchOffset = 0;

    while (orderItems.length < MAX_ORDER_ITEM_ROWS) {
      const pageLimit = Math.min(PAGE_SIZE, MAX_ORDER_ITEM_ROWS - orderItems.length);
      const { data, error } = await supabase
        .from("order_items")
        .select("order_id,product_id,quantity")
        .eq("organization_id", organizationId)
        .in("order_id", orderIdBatch)
        .order("id", { ascending: true })
        .range(batchOffset, batchOffset + pageLimit - 1);

      if (error) throw new Error("Inventory Agent could not read order line items.");
      const page = (data ?? []) as OrderItemRow[];
      orderItems.push(...page);

      if (page.length < pageLimit) break;
      batchOffset += page.length;

      if (orderItems.length >= MAX_ORDER_ITEM_ROWS) {
        orderItemsComplete = false;
        break;
      }
    }
  }

  if (orderItems.length >= MAX_ORDER_ITEM_ROWS) orderItemsComplete = false;

  const stockByProduct = new Map<string, number>();
  const fulfilledDemandByOrderProduct = new Map<string, number>();
  for (const movement of movements) {
    const movementQuantity = quantity(movement.quantity_delta);
    stockByProduct.set(
      movement.product_id,
      (stockByProduct.get(movement.product_id) ?? 0) + movementQuantity
    );

    // If a sale movement is already linked to an order, that quantity has
    // already reduced stock and must not be counted again as open demand.
    if (movement.movement_type === "sale" && movement.order_id && movementQuantity < 0) {
      const key = `${movement.order_id}:${movement.product_id}`;
      fulfilledDemandByOrderProduct.set(
        key,
        (fulfilledDemandByOrderProduct.get(key) ?? 0) + Math.abs(movementQuantity)
      );
    }
  }

  const committedDemandByProduct = new Map<string, number>();
  let orderLinesWithoutProduct = 0;
  for (const item of orderItems) {
    if (!item.product_id) {
      orderLinesWithoutProduct += 1;
      continue;
    }
    const orderProductKey = `${item.order_id}:${item.product_id}`;
    const fulfilledQuantity = fulfilledDemandByOrderProduct.get(orderProductKey) ?? 0;
    const remainingQuantity = Math.max(0, quantity(item.quantity) - fulfilledQuantity);
    committedDemandByProduct.set(
      item.product_id,
      (committedDemandByProduct.get(item.product_id) ?? 0) + remainingQuantity
    );
  }

  const reviewedProducts = products.map((product) => {
    const stockOnHand = roundQuantity(stockByProduct.get(product.id) ?? 0);
    const committedDemand = roundQuantity(committedDemandByProduct.get(product.id) ?? 0);
    const availableAfterCommittedOrders = roundQuantity(stockOnHand - committedDemand);
    const reorderLevel = roundQuantity(quantity(product.reorder_level));
    const additionalToReorderLevel = reorderLevel > 0
      ? roundQuantity(Math.max(0, reorderLevel - availableAfterCommittedOrders))
      : null;

    let status: "out_of_stock" | "below_reorder_level" | "healthy" | "reorder_level_not_set";
    if (availableAfterCommittedOrders <= 0) status = "out_of_stock";
    else if (reorderLevel > 0 && availableAfterCommittedOrders <= reorderLevel) status = "below_reorder_level";
    else if (reorderLevel <= 0) status = "reorder_level_not_set";
    else status = "healthy";

    return {
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      stock_on_hand: stockOnHand,
      confirmed_order_demand: committedDemand,
      estimated_available_after_confirmed_orders: availableAfterCommittedOrders,
      reorder_level: reorderLevel,
      additional_quantity_to_reach_reorder_level: additionalToReorderLevel,
      status
    };
  });

  const priority = { out_of_stock: 0, below_reorder_level: 1, reorder_level_not_set: 2, healthy: 3 };
  reviewedProducts.sort((left, right) =>
    priority[left.status] - priority[right.status] ||
    (right.additional_quantity_to_reach_reorder_level ?? 0) -
      (left.additional_quantity_to_reach_reorder_level ?? 0) ||
    left.name.localeCompare(right.name)
  );

  const outOfStock = reviewedProducts.filter((product) => product.status === "out_of_stock");
  const belowReorder = reviewedProducts.filter((product) => product.status === "below_reorder_level");
  const noReorderLevel = reviewedProducts.filter((product) => product.status === "reorder_level_not_set");
  const healthy = reviewedProducts.filter((product) => product.status === "healthy");

  const coverageWarnings: string[] = [];
  if (!productCatalogComplete) coverageWarnings.push("The active product catalogue reached the 1,000-product scan limit.");
  if (!movementHistoryComplete) coverageWarnings.push("Stock history reached the 10,000-movement scan limit; calculated quantities may be incomplete.");
  if (!openOrdersComplete) coverageWarnings.push("Confirmed orders reached the 2,000-order scan limit.");
  if (!orderItemsComplete) coverageWarnings.push("Order line items reached the 5,000-line scan limit; committed demand may be incomplete.");

  return {
    agent: "Inventory Agent",
    mode: "read_only",
    reviewed_at: new Date().toISOString(),
    summary: {
      active_products_reviewed: reviewedProducts.length,
      out_of_stock: outOfStock.length,
      below_reorder_level: belowReorder.length,
      healthy: healthy.length,
      reorder_level_not_set: noReorderLevel.length,
      confirmed_or_processing_orders_reviewed: openOrders.length,
      order_lines_without_product_reference: orderLinesWithoutProduct
    },
    products_needing_attention: [...outOfStock, ...belowReorder].slice(0, 30),
    products_without_reorder_levels: noReorderLevel.slice(0, 20),
    coverage: {
      complete: coverageWarnings.length === 0,
      stock_movements_scanned: movements.length,
      confirmed_order_lines_scanned: orderItems.length,
      warnings: coverageWarnings
    },
    interpretation: [
      "Stock on hand is calculated by summing this workspace's append-only stock movements.",
      "Only unfulfilled quantities on confirmed and processing orders are counted as committed demand; draft orders are excluded. Linked sale movements are not subtracted twice.",
      "Estimated available stock subtracts committed order demand for planning only. It does not reserve or deduct stock.",
      "Suggested additional quantity only restores projected stock to the configured reorder level; it is not a supplier order or a purchase recommendation."
    ]
  };
}
