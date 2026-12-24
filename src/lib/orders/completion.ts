export type CompletableOrder = {
  status: string;
  buyerConfirmedAt: string | null;
  autoCompletedAt: string | null;
  disputedAt: string | null;
};

export type DeliverySnapshot = {
  status: string | null;
  deliveredAt: string | null;
};

export function canBuyerConfirm(order: CompletableOrder): { ok: true } | { ok: false; reason: string } {
  if (order.status === "cancelled") return { ok: false, reason: "cancelled" };
  if (order.disputedAt) return { ok: false, reason: "disputed" };
  if (!["confirmed", "processing", "fulfilled"].includes(order.status)) {
    return { ok: false, reason: "not_ready" };
  }
  return { ok: true };
}

export function isOrderComplete(order: CompletableOrder): boolean {
  return order.status === "fulfilled" && Boolean(order.buyerConfirmedAt || order.autoCompletedAt);
}

export function shouldAutoComplete(input: {
  order: CompletableOrder;
  delivery: DeliverySnapshot;
  confirmDays: number;
  now?: Date;
}): boolean {
  if (input.order.buyerConfirmedAt || input.order.autoCompletedAt || input.order.disputedAt) {
    return false;
  }
  if (!["confirmed", "processing"].includes(input.order.status)) return false;
  if (input.delivery.status !== "delivered" || !input.delivery.deliveredAt) return false;
  const delivered = new Date(input.delivery.deliveredAt);
  if (Number.isNaN(delivered.getTime())) return false;
  const days = Math.min(30, Math.max(1, input.confirmDays || 3));
  const now = input.now ?? new Date();
  return now.getTime() - delivered.getTime() >= days * 24 * 60 * 60 * 1000;
}

export function moneyInAlreadyRecorded(status: string): boolean {
  return ["confirmed", "processing", "fulfilled"].includes(status);
}
