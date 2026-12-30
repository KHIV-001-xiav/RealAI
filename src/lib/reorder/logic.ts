export type ReorderProduct = {
  id: string;
  name: string;
  onHand: number;
  reorderLevel: number;
  reorderQuantity: number;
  preferredSupplierId: string | null;
};

export type OpenPurchaseOrder = {
  productId: string | null;
  status: string;
};

export function draftedPurchaseOrderCount(result: unknown): number | null {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const value = (result as Record<string, unknown>).drafted;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

const OPEN_PO_STATUSES = new Set([
  "drafted", "waiting_ok", "approved", "sent", "accepted",
]);

export function reorderQuantityFor(product: Pick<ReorderProduct, "reorderLevel" | "reorderQuantity">): number {
  if (product.reorderQuantity > 0) return product.reorderQuantity;
  return Math.max(product.reorderLevel, 1);
}

export function shouldDraftReorder(
  product: ReorderProduct,
  openOrders: OpenPurchaseOrder[],
): boolean {
  if (!product.preferredSupplierId) return false;
  if (!(product.reorderLevel > 0)) return false;
  if (product.onHand > product.reorderLevel) return false;
  return !openOrders.some((order) =>
    order.productId === product.id && OPEN_PO_STATUSES.has(order.status),
  );
}

export function pickNextSupplier<T extends { id: string; rank: number; name: string }>(
  suppliers: T[],
  declinedSupplierId: string,
): T | null {
  const remaining = suppliers
    .filter((supplier) => supplier.id !== declinedSupplierId)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return remaining[0] ?? null;
}

export function isLeadTimeElapsed(input: {
  sentAt: string | Date;
  leadTimeDays: number;
  now?: Date;
}): boolean {
  const sent = input.sentAt instanceof Date ? input.sentAt : new Date(input.sentAt);
  if (Number.isNaN(sent.getTime())) return false;
  const days = Math.max(input.leadTimeDays, 1);
  const now = input.now ?? new Date();
  return now.getTime() - sent.getTime() >= days * 24 * 60 * 60 * 1000;
}
