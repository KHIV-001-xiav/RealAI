"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createInventoryMovementAction, type CreateMovementState } from "@/app/actions/inventory";

const initialState: CreateMovementState = {};
const movementOptions = [
  ["opening", "Opening balance · adds stock"],
  ["purchase", "Purchase received · adds stock"],
  ["sale", "Sale or issue · removes stock"],
  ["return", "Customer return · adds stock"],
  ["transfer_in", "Transfer received · adds stock"],
  ["transfer_out", "Transfer sent · removes stock"],
  ["correction", "Stock correction · signed quantity"]
];

type ProductOption = { id: string; name: string; unit: string; sku: string | null };

export function InventoryMovementForm({ products }: { products: ProductOption[] }) {
  const [state, action, pending] = useActionState(createInventoryMovementAction, initialState);

  if (products.length === 0) {
    return (
      <div className="inventory-empty">
        Add an active product before recording stock. <Link className="inventory-link" href="/products">Open the product catalogue →</Link>
      </div>
    );
  }

  return (
    <form action={action} className="inventory-form">
      <label className="auth-field">
        Product
        <select name="product_id" required defaultValue="">
          <option value="" disabled>Choose a product</option>
          {products.map((product) => (
            <option value={product.id} key={product.id}>
              {product.name}{product.sku ? ` · ${product.sku}` : ""} ({product.unit})
            </option>
          ))}
        </select>
      </label>
      <label className="auth-field">
        Movement type
        <select name="movement_type" defaultValue="purchase">
          {movementOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      <label className="auth-field">
        Quantity
        <input name="quantity" type="number" step="0.001" required defaultValue="1" inputMode="decimal" />
      </label>
      <p className="inventory-form-help">Use a positive quantity for normal movements. Sales and outgoing transfers are stored as decreases. A stock correction may be positive or negative.</p>
      <label className="auth-field">
        Reference
        <input name="reference" type="text" maxLength={120} placeholder="Invoice, receipt, or delivery reference" />
      </label>
      <label className="auth-field">
        Note
        <textarea name="note" maxLength={800} rows={3} placeholder="Optional reason or context for this movement" />
      </label>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      {state.success ? <p className="customer-success" role="status">{state.success}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? "Recording movement…" : "Record stock movement"}
      </button>
    </form>
  );
}
