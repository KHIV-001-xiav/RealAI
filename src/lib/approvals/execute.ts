import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createCustomerWithApproval,
  createOrderWithApproval,
  createProductWithApproval,
  recordReceivedStockWithApproval,
} from "@/app/dashboard/agent-actions";
import {
  cancelOrderRecord,
  confirmOrderRecord,
  fulfillOrderRecord,
  recordOrderPaymentStatus,
  updateCustomerRecord,
  updateProductRecord,
} from "@/app/dashboard/record-actions";
import { validateApprovalPayload, type ApprovalActionType } from "@/lib/approvals/payloads";
import { executePublishListing, executeSendPurchaseOrder } from "@/app/dashboard/loop-actions";
import { createOrderPaymentLink } from "@/app/dashboard/payment-actions";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

export async function executeApprovedAction(input: {
  supabase: SupabaseClient;
  organizationId: string;
  actionType: ApprovalActionType;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; message: string; result?: Record<string, unknown> }> {
  const validation = validateApprovalPayload(input.actionType, input.payload);
  if (!validation.ok) return validation;

  switch (input.actionType) {
    case "create_customer": {
      const result = await createCustomerWithApproval({
        organizationId: input.organizationId,
        name: asString(input.payload.name),
        businessName: asString(input.payload.businessName),
        phone: asString(input.payload.phone),
        email: asString(input.payload.email),
      });
      return { ok: result.ok, message: result.message };
    }
    case "update_customer": {
      const result = await updateCustomerRecord({
        customerId: asString(input.payload.customerId),
        name: asString(input.payload.name),
        businessName: asString(input.payload.businessName),
        phone: asString(input.payload.phone),
        email: asString(input.payload.email),
        notes: asString(input.payload.notes),
        isActive: input.payload.isActive !== false,
      });
      return { ok: result.ok, message: result.message };
    }
    case "create_product": {
      const result = await createProductWithApproval({
        organizationId: input.organizationId,
        sku: asString(input.payload.sku),
        name: asString(input.payload.name),
        category: asString(input.payload.category),
        unit: asString(input.payload.unit) || "unit",
        costPrice: input.payload.costPrice == null || input.payload.costPrice === ""
          ? null
          : asNumber(input.payload.costPrice),
        sellingPrice: asNumber(input.payload.sellingPrice),
        reorderLevel: asNumber(input.payload.reorderLevel ?? 0),
        initialQuantity: asNumber(input.payload.initialQuantity ?? 0),
      });
      return { ok: result.ok, message: result.message, result: { productId: result.productId } };
    }
    case "update_product": {
      const result = await updateProductRecord({
        productId: asString(input.payload.productId),
        name: asString(input.payload.name),
        sku: asString(input.payload.sku),
        category: asString(input.payload.category),
        unit: asString(input.payload.unit) || "unit",
        costPrice: input.payload.costPrice == null || input.payload.costPrice === ""
          ? null
          : asNumber(input.payload.costPrice),
        sellingPrice: asNumber(input.payload.sellingPrice),
        reorderLevel: asNumber(input.payload.reorderLevel ?? 0),
      });
      return { ok: result.ok, message: result.message };
    }
    case "receive_stock": {
      const result = await recordReceivedStockWithApproval({
        productId: asString(input.payload.productId),
        quantity: asNumber(input.payload.quantity),
        note: asString(input.payload.note),
      });
      return { ok: result.ok, message: result.message };
    }
    case "create_order": {
      const lines = Array.isArray(input.payload.lines) ? input.payload.lines : [];
      const result = await createOrderWithApproval({
        organizationId: input.organizationId,
        requestKey: asString(input.payload.requestKey) || crypto.randomUUID(),
        customerId: asString(input.payload.customerId) || null,
        notes: asString(input.payload.notes),
        lines: lines.map((line) => {
          const row = line && typeof line === "object" ? line as Record<string, unknown> : {};
          return { productId: asString(row.productId), quantity: asNumber(row.quantity) };
        }),
      });
      return {
        ok: result.ok,
        message: result.message,
        result: { orderId: result.orderId, orderNumber: result.orderNumber },
      };
    }
    case "confirm_order": {
      const result = await confirmOrderRecord(asString(input.payload.orderId));
      return { ok: result.ok, message: result.message };
    }
    case "cancel_order": {
      const result = await cancelOrderRecord(asString(input.payload.orderId));
      return { ok: result.ok, message: result.message };
    }
    case "fulfill_order": {
      const result = await fulfillOrderRecord(asString(input.payload.orderId));
      return { ok: result.ok, message: result.message };
    }
    case "record_payment": {
      const status = asString(input.payload.paymentStatus) as
        "unpaid" | "partially_paid" | "paid" | "refunded" | "under_review";
      const result = await recordOrderPaymentStatus(asString(input.payload.orderId), status);
      return { ok: result.ok, message: result.message };
    }
    case "create_payment_link": {
      const result = await createOrderPaymentLink({
        orderId: asString(input.payload.orderId),
        provider: input.payload.provider === "flutterwave" ? "flutterwave" : "pesapal",
        environment: asString(input.payload.environment) as "sandbox" | "live",
      });
      return {
        ok: result.ok,
        message: result.message,
        ...(result.url ? { result: { paymentUrl: result.url } } : {}),
      };
    }
    case "publish_listing": {
      const result = await executePublishListing({
        organizationId: input.organizationId,
        payload: input.payload,
      });
      return { ok: result.ok, message: result.message };
    }
    case "send_purchase_order": {
      const result = await executeSendPurchaseOrder(asString(input.payload.purchaseOrderId));
      return { ok: result.ok, message: result.message };
    }
    default:
      return { ok: false, message: "That approval action is not supported." };
  }
}
