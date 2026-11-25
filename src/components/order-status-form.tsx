"use client";

import { useActionState } from "react";
import { updateOrderStatusAction, type UpdateOrderStatusState } from "@/app/actions/order-status";

const initialState: UpdateOrderStatusState = {};

const statusLabels: Record<string, string> = {
  pending: "Submit for review",
  confirmed: "Confirm order",
  processing: "Start processing",
  ready: "Mark ready",
  dispatched: "Mark dispatched",
  delivered: "Confirm delivery",
  cancelled: "Cancel order"
};

export function OrderStatusForm({
  orderId,
  allowedStatuses
}: {
  orderId: string;
  allowedStatuses: string[];
}) {
  const [state, action, pending] = useActionState(updateOrderStatusAction, initialState);

  if (allowedStatuses.length === 0) {
    return <p className="order-fulfilment-note">This order is closed. No further status changes are available.</p>;
  }

  return (
    <form action={action} className="order-status-form">
      <input type="hidden" name="order_id" value={orderId} />
      <label className="auth-field">
        Next step
        <select name="status" defaultValue={allowedStatuses[0]}>
          {allowedStatuses.map((status) => (
            <option value={status} key={status}>{statusLabels[status] ?? status}</option>
          ))}
        </select>
      </label>
      <p className="order-fulfilment-note">The database enforces the allowed status sequence and records each change in the audit log. Cancellation is restricted to workspace owners, admins, and managers.</p>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      {state.success ? <p className="customer-success" role="status">{state.success}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? "Updating order…" : "Update order status"}
      </button>
    </form>
  );
}
