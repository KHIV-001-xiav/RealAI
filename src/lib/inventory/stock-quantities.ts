import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE_SIZE = 1000;
const MAX_MOVEMENTS = 50_000;

export type StockMovementRow = {
  id: string;
  created_at: string;
  product_id: string;
  quantity_delta: number | string | null;
};

export function sumStockMovements(
  movements: Array<{ product_id: string; quantity_delta: number | string | null }>,
): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const movement of movements) {
    quantities.set(
      movement.product_id,
      (quantities.get(movement.product_id) ?? 0) + Number(movement.quantity_delta ?? 0),
    );
  }
  return quantities;
}

/**
 * Load every matching stock movement. Supabase caps a single select at 1,000
 * rows by default, so inventory totals must page through the ledger.
 */
export async function loadStockQuantities(input: {
  supabase: SupabaseClient;
  organizationIds: string[];
  productIds?: string[];
}): Promise<{ quantities: Map<string, number>; complete: boolean; movementCount: number }> {
  const { supabase, organizationIds, productIds } = input;
  if (organizationIds.length === 0 || (productIds && productIds.length === 0)) {
    return { quantities: new Map(), complete: true, movementCount: 0 };
  }

  let countQuery = supabase
    .from("stock_movements")
    .select("id", { count: "exact", head: true })
    .in("organization_id", organizationIds);
  if (productIds) countQuery = countQuery.in("product_id", productIds);

  const countResult = await countQuery;
  if (countResult.error) throw countResult.error;

  const movementCount = countResult.count ?? 0;
  if (movementCount > MAX_MOVEMENTS) {
    return { quantities: new Map(), complete: false, movementCount };
  }

  const movements: StockMovementRow[] = [];
  for (let offset = 0; offset < movementCount; offset += PAGE_SIZE) {
    let pageQuery = supabase
      .from("stock_movements")
      .select("id,created_at,product_id,quantity_delta")
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, Math.min(offset + PAGE_SIZE - 1, movementCount - 1));
    if (productIds) pageQuery = pageQuery.in("product_id", productIds);

    const page = await pageQuery;
    if (page.error) throw page.error;
    movements.push(...((page.data ?? []) as StockMovementRow[]));
    if (!page.data?.length) break;
  }

  if (movements.length !== movementCount) {
    return { quantities: new Map(), complete: false, movementCount };
  }

  return {
    quantities: sumStockMovements(movements),
    complete: true,
    movementCount,
  };
}
