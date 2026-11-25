"use client";

import { useActionState } from "react";
import { createProductAction, type CreateProductState } from "@/app/actions/products";

const initialState: CreateProductState = {};
const units = ["piece", "kg", "g", "litre", "ml", "bag", "box", "pack", "crate", "tonne", "metre", "service"];

export function ProductForm({ currency, fractionDigits }: { currency: string; fractionDigits: number }) {
  const [state, action, pending] = useActionState(createProductAction, initialState);
  const priceStep = fractionDigits === 0 ? "1" : `0.${"0".repeat(fractionDigits - 1)}1`;

  return (
    <form action={action} className="product-form">
      <label className="auth-field">
        Product name
        <input name="name" type="text" minLength={1} maxLength={180} required placeholder="e.g. Grade A maize flour" />
      </label>
      <div className="product-form-row">
        <label className="auth-field">
          SKU or product code
          <input name="sku" type="text" maxLength={80} placeholder="Optional code" />
        </label>
        <label className="auth-field">
          Unit of measure
          <select name="unit" defaultValue="piece">
            {units.map((unit) => <option value={unit} key={unit}>{unit}</option>)}
          </select>
        </label>
      </div>
      <label className="auth-field">
        Selling price ({currency})
        <input name="selling_price" type="number" min="0" step={priceStep} inputMode="decimal" placeholder="Optional" />
      </label>
      <p className="product-form-help">Enter the normal amount in {currency}. XiAV stores it in the currency&apos;s smallest unit.</p>
      <label className="auth-field">
        Reorder alert threshold (in this product&apos;s unit)
        <input name="reorder_level" type="number" min="0" max="99999999999.999" step="0.001" defaultValue="0" />
      </label>
      <label className="auth-field">
        Description
        <textarea name="description" maxLength={1200} rows={3} placeholder="Optional product details, grade, size, or specification" />
      </label>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      {state.success ? <p className="customer-success" role="status">{state.success}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? "Saving product…" : "Add product"}
      </button>
    </form>
  );
}
