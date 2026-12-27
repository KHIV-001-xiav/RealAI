"use client";

import { useMemo, useState, type FormEvent } from "react";
import { createStorefrontOrderRequest } from "@/app/store/order-actions";
import { ProductPhoto } from "@/components/product-photo";
import { formatMoney } from "@/lib/money/currency";

export type StorefrontProduct = {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  selling_price: number | string;
  image_path?: string | null;
};

function formatPrice(value: number, currency: string): string {
  return formatMoney(value, currency);
}

export function StorefrontCatalogue({
  products,
  currency,
  storeName,
  storeSlug,
}: {
  products: StorefrontProduct[];
  currency: string;
  storeName: string;
  storeSlug: string;
}) {
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [buyerType, setBuyerType] = useState<"individual" | "business">("individual");
  const [requestKey, setRequestKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; requestNumber?: string } | null>(null);

  const selected = useMemo(
    () => products
      .map((product) => ({ product, quantity: Number(quantities[product.id] ?? "0") }))
      .filter((item) => Number.isFinite(item.quantity) && item.quantity > 0),
    [products, quantities],
  );

  const productCount = selected.length;
  const itemCount = selected.reduce((sum, item) => sum + item.quantity, 0);
  const estimatedTotal = selected.reduce(
    (sum, item) => sum + item.quantity * Number(item.product.selling_price),
    0,
  );

  function changeQuantity(id: string, next: number) {
    if (!Number.isFinite(next)) return;
    setResult(null);
    setQuantities((current) => ({
      ...current,
      [id]: String(Math.max(0, Math.min(1_000_000, Math.round(next * 1000) / 1000))),
    }));
  }

  function setQuantityText(id: string, value: string) {
    if (value !== "" && !/^\d{0,7}(?:\.\d{0,3})?$/.test(value)) return;
    if (value !== "" && Number(value) > 1_000_000) return;
    setResult(null);
    setQuantities((current) => ({ ...current, [id]: value }));
  }

  function removeProduct(id: string) {
    setResult(null);
    setQuantities((current) => {
      const updated = { ...current };
      delete updated[id];
      return updated;
    });
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || selected.length === 0) return;

    const key = requestKey || globalThis.crypto.randomUUID();
    if (!requestKey) setRequestKey(key);
    setSubmitting(true);
    setResult(null);

    try {
      const response = await createStorefrontOrderRequest({
        storeSlug,
        requestKey: key,
        customerName,
        customerPhone,
        customerNote: [buyerType === "business" ? "Buyer type: business / bulk purchase." : "Buyer type: individual purchase.", customerNote.trim()].filter(Boolean).join("\\n").slice(0, 1000),
        lines: selected.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
      });
      setResult(response);
      if (response.ok) {
        setQuantities({});
        setRequestKey("");
        setCustomerNote("");
      }
    } catch {
      setResult({
        ok: false,
        message: "XiAV could not confirm the result. Retry using the same page; it will protect against duplicate requests.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="public-store-product-grid">
        {products.map((product) => {
          const quantity = Number(quantities[product.id] ?? "0");
          const inCart = Object.prototype.hasOwnProperty.call(quantities, product.id);
          return (
            <article className="public-store-product" key={product.id}>
              {product.image_path ? (
                <ProductPhoto path={product.image_path} name={product.name} className="public-store-product-photo" />
              ) : (
                <div className="public-store-product-mark" aria-hidden="true">◇</div>
              )}
              <div className="public-store-product-copy">
                <span>{product.category || "Product"}</span>
                <h3>{product.name}</h3>
                <p>Sold per {product.unit}</p>
              </div>
              <strong>{formatPrice(Number(product.selling_price), currency)}</strong>
              <div className="public-store-product-controls">
                {!inCart ? (
                  <button
                    className="public-store-add-button"
                    type="button"
                    onClick={() => changeQuantity(product.id, 1)}
                    aria-label={"Add " + product.name + " to your request"}
                  >
                    Add to request <span aria-hidden="true">＋</span>
                  </button>
                ) : (
                  <div className="public-store-quantity" aria-label={"Quantity for " + product.name}>
                    <button
                      type="button"
                      onClick={() => changeQuantity(product.id, quantity - 1)}
                      aria-label={"Remove one " + product.name}
                    >
                      −
                    </button>
                    <input
                      className="public-store-quantity-input"
                      type="text"
                      inputMode="decimal"
                      value={quantities[product.id] ?? ""}
                      onChange={(event) => setQuantityText(product.id, event.target.value)}
                      aria-label={"Quantity of " + product.name}
                    />
                    <button
                      type="button"
                      onClick={() => changeQuantity(product.id, quantity + 1)}
                      aria-label={"Add one " + product.name}
                      disabled={quantity >= 1_000_000}
                    >
                      ＋
                    </button>
                    <button
                      className="public-store-remove-product"
                      type="button"
                      onClick={() => removeProduct(product.id)}
                      aria-label={"Remove " + product.name + " from request"}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {itemCount > 0 && (
        <section className="public-store-checkout">
          <div className="public-store-request-summary" aria-live="polite">
            <div className="public-store-request-total">
              <span>{productCount} product{productCount === 1 ? "" : "s"} selected</span>
              <strong>Estimated total: {formatPrice(estimatedTotal, currency)}</strong>
              <small>The business will confirm product availability and the final price.</small>
            </div>
            <span className="public-store-checkout-business">{storeName}</span>
          </div>

          <form className="public-store-request-form" onSubmit={submitRequest}>
            <div>
              <p className="eyebrow">PURCHASE DETAILS</p>
              <h3>Tell the business how to reach you.</h3>
              <p className="public-store-form-note">
                Your name and phone number will be shared with this business to process your request.
              </p>
            </div>
            <div className="public-store-request-fields">
              <label className="field">
                Buying as
                <select value={buyerType} onChange={(event) => setBuyerType(event.target.value === "business" ? "business" : "individual")} disabled={submitting}>
                  <option value="individual">Individual customer</option>
                  <option value="business">Business / bulk buyer</option>
                </select>
                <span className="field-help">The seller can confirm a suitable quote for larger quantities.</span>
              </label>
              <label className="field">
                Your name
                <input
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  minLength={2}
                  maxLength={120}
                  autoComplete="name"
                  required
                  disabled={submitting}
                />
              </label>
              <label className="field">
                Phone number
                <input
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="256772123456"
                  pattern="[+0-9() -]{8,24}"
                  maxLength={24}
                  autoComplete="tel"
                  required
                  disabled={submitting}
                />
                <span className="field-help">Include your country code, for example 256 for Uganda.</span>
              </label>
            </div>
            <label className="field">
              Note for the business (optional)
              <textarea
                value={customerNote}
                onChange={(event) => setCustomerNote(event.target.value)}
                rows={3}
                maxLength={900}
                placeholder="Delivery area, preferred collection time, quantity requirements or other details…"
                disabled={submitting}
              />
            </label>
            <label className="public-store-consent">
              <input type="checkbox" required disabled={submitting} />
              <span>I agree to share these details with the business so it can respond to my request.</span>
            </label>
            {result && (
              <div className={result.ok ? "public-store-result public-store-result-success" : "public-store-result public-store-result-error"} role="status">
                {result.ok && result.requestNumber && <strong>Request reference: {result.requestNumber}</strong>}
                <p>{result.message}</p>
              </div>
            )}
            <button className="button button-primary public-store-submit" type="submit" disabled={submitting}>
              {submitting ? "Sending request…" : "Place order request"}
            </button>
            <p className="public-store-form-disclaimer">
              This is a request, not a confirmed order. The seller confirms availability, any bulk quote and delivery before payment.
            </p>
          </form>
        </section>
      )}
    </>
  );
}
