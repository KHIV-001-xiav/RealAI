"use client";

import { useState } from "react";
import { createOrder } from "@/app/orders/actions";
import { formatCurrency } from "@/lib/format";

type ProductChoice = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  sellingPrice: number;
  stock: number;
};

type CustomerChoice = {
  id: string;
  name: string;
  businessName: string | null;
};

type OrderLineDraft = {
  id: number;
  productId: string;
  quantity: string;
};

export function OrderForm({
  products,
  customers,
  currency,
  requestKey
}: {
  products: ProductChoice[];
  customers: CustomerChoice[];
  currency: string;
  requestKey: string;
}) {
  const [lines, setLines] = useState<OrderLineDraft[]>([
    { id: 1, productId: "", quantity: "1" }
  ]);
  const [nextId, setNextId] = useState(2);

  const serialisedLines = JSON.stringify(lines.map((line) => ({
    product_id: line.productId,
    quantity: Number(line.quantity)
  })));
  const ready = products.length > 0 && lines.length > 0 && lines.every((line) =>
    Boolean(line.productId) &&
    Number.isFinite(Number(line.quantity)) &&
    Number(line.quantity) > 0 &&
    Number(line.quantity) <= 1_000_000_000 &&
    Math.round(Number(line.quantity) * 1000) === Number(line.quantity) * 1000
  );
  const estimatedTotal = lines.reduce((total, line) => {
    const product = products.find((item) => item.id === line.productId);
    const quantity = Number(line.quantity);
    return total + (product && Number.isFinite(quantity) && quantity > 0 ? product.sellingPrice * quantity : 0);
  }, 0);

  function updateLine(id: number, patch: Partial<OrderLineDraft>) {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  }

  function addLine() {
    if (lines.length >= 50) return;
    setLines((current) => [...current, { id: nextId, productId: "", quantity: "1" }]);
    setNextId((value) => value + 1);
  }

  function removeLine(id: number) {
    setLines((current) => current.length > 1 ? current.filter((line) => line.id !== id) : current);
  }

  return (
    <form className="auth-form operations-form order-create-form" action={createOrder}>
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="lines" value={serialisedLines} />

      <div className="operations-form-grid">
        <div>
          <label htmlFor="order-customer">Customer</label>
          <select id="order-customer" name="customerId" defaultValue="">
            <option value="">Walk-in / no linked customer</option>
            {customers.map((customer) => (
              <option value={customer.id} key={customer.id}>
                {customer.businessName ? `${customer.businessName} — ${customer.name}` : customer.name}
              </option>
            ))}
          </select>
        </div>
        <div className="order-currency-note">
          <span>Workspace currency</span>
          <strong>{currency}</strong>
          <small>Prices are read from your active product catalogue.</small>
        </div>
      </div>

      <div className="order-lines-heading">
        <div><span className="eyebrow">ORDER CONTENTS</span><h3>Products and quantities</h3></div>
        <span>{lines.length} / 50 lines</span>
      </div>

      {products.length === 0 ? (
        <div className="operations-empty">
          <strong>No active products available</strong>
          <span>Add a product in Inventory before creating an order.</span>
        </div>
      ) : (
        <div className="order-line-list">
          {lines.map((line, index) => {
            const product = products.find((item) => item.id === line.productId);
            return (
              <div className="order-line-card" key={line.id}>
                <div className="order-line-number">{String(index + 1).padStart(2, "0")}</div>
                <div className="order-line-fields">
                  <div>
                    <label htmlFor={`order-product-${line.id}`}>Product *</label>
                    <select
                      id={`order-product-${line.id}`}
                      value={line.productId}
                      required
                      onChange={(event) => updateLine(line.id, { productId: event.target.value })}
                    >
                      <option value="" disabled>Select a product</option>
                      {products.map((item) => (
                        <option value={item.id} key={item.id}>{item.name} · {item.sku}</option>
                      ))}
                    </select>
                    {product && (
                      <small className="order-product-meta">
                        {formatCurrency(product.sellingPrice, currency)} / {product.unit}
                        <span> · </span>
                        {product.stock.toLocaleString("en-UG")} {product.unit} on hand
                      </small>
                    )}
                  </div>
                  <div className="order-quantity-field">
                    <label htmlFor={`order-quantity-${line.id}`}>Quantity *</label>
                    <input
                      id={`order-quantity-${line.id}`}
                      type="number"
                      inputMode="decimal"
                      min="0.001"
                      max="1000000000"
                      step="0.001"
                      required
                      value={line.quantity}
                      onChange={(event) => updateLine(line.id, { quantity: event.target.value })}
                    />
                  </div>
                  <div className="order-line-total">
                    <span>Line estimate</span>
                    <strong>{formatCurrency(product ? product.sellingPrice * (Number(line.quantity) || 0) : 0, currency)}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="order-line-remove"
                  onClick={() => removeLine(line.id)}
                  disabled={lines.length === 1}
                  aria-label={`Remove product line ${index + 1}`}
                >×</button>
              </div>
            );
          })}
        </div>
      )}

      <button type="button" className="button button--secondary order-add-line" onClick={addLine} disabled={lines.length >= 50 || products.length === 0}>
        + Add another product
      </button>

      <div>
        <label htmlFor="order-notes">Order notes</label>
        <textarea id="order-notes" name="notes" rows={3} maxLength={4000} placeholder="Optional delivery details, customer request or internal note" />
      </div>

      <div className="order-form-summary">
        <span>Estimated order total <small>Based on current catalogue prices</small></span>
        <strong>{formatCurrency(estimatedTotal, currency)}</strong>
      </div>

      <div className="operations-form-footer">
        <span>Creates a draft order. Stock is not deducted until an authorised confirmation step is implemented.</span>
        <button className="button button--primary" type="submit" disabled={!ready}>Create draft order</button>
      </div>
    </form>
  );
}
