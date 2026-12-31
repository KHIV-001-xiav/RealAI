export const APPROVAL_ACTION_TYPES = [
  "create_customer",
  "update_customer",
  "create_product",
  "update_product",
  "receive_stock",
  "create_order",
  "confirm_order",
  "cancel_order",
  "fulfill_order",
  "record_payment",
  "create_payment_link",
  "publish_listing",
  "send_purchase_order",
] as const;

export type ApprovalActionType = (typeof APPROVAL_ACTION_TYPES)[number];

export type ApprovalPayload = Record<string, unknown>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

export function isApprovalActionType(value: string): value is ApprovalActionType {
  return (APPROVAL_ACTION_TYPES as readonly string[]).includes(value);
}

export function validateApprovalPayload(
  actionType: ApprovalActionType,
  payload: ApprovalPayload,
): { ok: true } | { ok: false; message: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, message: "The approval details are missing." };
  }

  switch (actionType) {
    case "create_customer": {
      const name = asString(payload.name);
      if (name.length < 1 || name.length > 160) {
        return { ok: false, message: "A customer name is required." };
      }
      return { ok: true };
    }
    case "update_customer": {
      if (!UUID_PATTERN.test(asString(payload.customerId))) {
        return { ok: false, message: "Choose a valid customer to update." };
      }
      const name = asString(payload.name);
      if (name.length < 1 || name.length > 160) {
        return { ok: false, message: "A customer name is required." };
      }
      return { ok: true };
    }
    case "create_product": {
      if (!asString(payload.name) || !asString(payload.sku)) {
        return { ok: false, message: "A product name and SKU are required." };
      }
      const sellingPrice = asNumber(payload.sellingPrice);
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        return { ok: false, message: "Enter a valid selling price." };
      }
      return { ok: true };
    }
    case "update_product": {
      if (!UUID_PATTERN.test(asString(payload.productId))) {
        return { ok: false, message: "Choose a valid product to update." };
      }
      return { ok: true };
    }
    case "receive_stock": {
      if (!UUID_PATTERN.test(asString(payload.productId))) {
        return { ok: false, message: "Choose a valid product for the stock receipt." };
      }
      const quantity = asNumber(payload.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { ok: false, message: "Enter a positive received quantity." };
      }
      return { ok: true };
    }
    case "create_order": {
      if (!Array.isArray(payload.lines) || payload.lines.length < 1 || payload.lines.length > 50) {
        return { ok: false, message: "An order needs between 1 and 50 product lines." };
      }
      for (const line of payload.lines) {
        if (!line || typeof line !== "object" || Array.isArray(line)) {
          return { ok: false, message: "Each order line needs a valid product and quantity." };
        }
        const row = line as Record<string, unknown>;
        if (!UUID_PATTERN.test(asString(row.productId))) {
          return { ok: false, message: "Choose a valid product for every order line." };
        }
        const quantity = asNumber(row.quantity);
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000 ||
            Math.round(quantity * 1000) !== quantity * 1000) {
          return { ok: false, message: "Each order quantity must be positive and use no more than three decimal places." };
        }
      }
      if (payload.customerId != null && asString(payload.customerId) &&
          !UUID_PATTERN.test(asString(payload.customerId))) {
        return { ok: false, message: "Choose a valid customer for this order." };
      }
      return { ok: true };
    }
    case "create_payment_link": {
      if (!UUID_PATTERN.test(asString(payload.orderId))) {
        return { ok: false, message: "Choose a valid order for the payment link." };
      }
      if (payload.environment !== "sandbox" && payload.environment !== "live") {
        return { ok: false, message: "Choose sandbox or live payment mode." };
      }
      if (payload.provider != null && payload.provider !== "pesapal" && payload.provider !== "flutterwave") {
        return { ok: false, message: "Choose Pesapal or Flutterwave for this payment link." };
      }
      return { ok: true };
    }
    case "confirm_order":
    case "cancel_order":
    case "fulfill_order": {
      if (!UUID_PATTERN.test(asString(payload.orderId))) {
        return { ok: false, message: "Choose a valid order." };
      }
      return { ok: true };
    }
    case "record_payment": {
      if (!UUID_PATTERN.test(asString(payload.orderId))) {
        return { ok: false, message: "Choose a valid order." };
      }
      const paymentStatus = asString(payload.paymentStatus);
      if (!["paid", "unpaid", "under_review"].includes(paymentStatus)) {
        return { ok: false, message: "XiAV records full payments only. Partial payments and refunds need their own amount and refund records before they can be recorded." };
      }
      return { ok: true };
    }
    case "publish_listing": {
      if (!asString(payload.name) || !asString(payload.sku)) {
        return { ok: false, message: "A product name and price are required." };
      }
      const sellingPrice = asNumber(payload.sellingPrice);
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        return { ok: false, message: "Enter a valid selling price." };
      }
      return { ok: true };
    }
    case "send_purchase_order": {
      if (!UUID_PATTERN.test(asString(payload.purchaseOrderId))) {
        return { ok: false, message: "Choose a valid supply order." };
      }
      return { ok: true };
    }
    default:
      return { ok: false, message: "That approval action is not supported." };
  }
}

export function canDecideApprovals(role: string): boolean {
  return ["owner", "admin", "manager"].includes(role);
}

export function canRequestApprovals(role: string): boolean {
  return ["owner", "admin", "manager", "staff"].includes(role);
}
