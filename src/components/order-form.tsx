"use client";

import Link from "next/link";
import { useState, useActionState } from "react";
import { createOrderAction, type CreateOrderState } from "@/app/actions/orders";
import { formatMinorCurrency } from "@/lib/currency";

const initialState: CreateOrderState = {};

type CustomerOption = { id: string; name: string };
type ProductOption = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  selling_price_minor: number | string;
};

type OrderLine = { key: number; productId: string; quantity: string };

export function OrderForm({
  customers,
  products,
  currency
}: {
  customers: CustomerOption[];
  products: ProductOption[];
  currency: string;
}) {
  const [state, action, pending] = useActionState(createOrderAction, initialState);
  const [lines, setLines] = useState<OrderLine[]>([
    { key: 1, productId: products[0]?.id ?? "", quantity: "1" }
  ]);
  const [nextKey, setNextKey] = useState(2);

  function updateLine(key: number, updates: Partial<OrderLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...updates } : line));
  }

  function addLine() {
    if (lines.length >= 50) return;
    setLines((current) => [...current, {
      key: nextKey,
      productId: products[0]?.id ?? "",
      quantity: "1"
    }]);
    setNextKey((value) => value + 1);
  }

  function removeLine(key: number) {
    setLines((current) => current.length > 1 ? current.filter((line) => line.key !== key) : current);
  }

  const serialisedItems = JSON.stringify(lines.map((line) => ({
    product_id: line.productId,
    quantity: line.quantity
  })));

  return (
    <form action={action} className="order-form">
      <label className="auth-field">
        Customer
        <select name="customer_id" required defaultValue="">
          <option value="" disabled>Choose a customer</option>
          {customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}
        </select>
      </label>

      <div className="order-lines-heading">
        <div><p className="eyebrow">ORDER CONTENTS</p><strong>Products and quantities</strong></div>
        <button className="secondary-button" type="button" onClick={addLine} disabled={lines.length >= 50}>+ Add line</button>
      </div>

      <input type="hidden" name="items" value={serialisedItems} />
      <div className="order-lines">
        {lines.map((line, index) => {
          const selectedProduct = products.find((product) => product.id === line.productId);
          return (
            <div className="order-line" key={line.key}>
              <div className="order-line-title"><span>LINE {index + 1}</span>{lines.length > 1 ? <button className="remove-line-button" type="button" onClick={() => removeLine(line.key)} aria-label={`Remove line ${index + 1}`}>Remove</button> : null}</div>
              <label className="auth-field">
                Product
                <select value={line.productId} onChange={(event) => updateLine(line.key, { productId: event.target.value })} required>
                  {products.map((product) => (
                    <option value={product.id} key={product.id}>
                      {product.name}{product.sku ? ` · ${product.sku}` : ""} — {formatMinorCurrency(product.selling_price_minor, currency)} / {product.unit}
                    </option>
                  ))}
                </select>
              </label>
              <div className="order-quantity-row">
                <label className="auth-field">
                  Quantity ({selectedProduct?.unit ?? "unit"})
                  <input type="number" min="0.001" max="99999999999.999" step="0.001" inputMode="decimal" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required />
                </label>
                <div className="order-line-price"><span>Catalogue price</span><strong>{selectedProduct ? formatMinorCurrency(selectedProduct.selling_price_minor, currency) : "—"}</strong></div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="order-form-help">Prices are taken from the product catalogue on the server. The order and all its line items are saved together in one database transaction.</p>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      {state.success ? <p className="customer-success" role="status">{state.success}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending || customers.length === 0 || products.length === 0}>
        {pending ? "Creating order…" : "Create draft order"}
      </button>
      <p className="order-form-help">Need to add a customer or selling price first? <Link href="/customers">Customers</Link> · <Link href="/products">Products</Link></p>
    </form>
  );
}
