"use client";

import { useMemo, useState } from "react";

export type StorefrontProduct = {
  key: string;
  name: string;
  category: string | null;
  unit: string;
  selling_price: number | string;
};

function formatPrice(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: currency.trim(),
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return currency.trim() + " " + value.toLocaleString("en-UG");
  }
}

export function StorefrontCatalogue({
  products,
  currency,
  storeName,
  whatsappPhone,
}: {
  products: StorefrontProduct[];
  currency: string;
  storeName: string;
  whatsappPhone: string | null;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const selected = useMemo(
    () => products
      .map((product) => ({ product, quantity: quantities[product.key] ?? 0 }))
      .filter((item) => item.quantity > 0),
    [products, quantities],
  );

  const itemCount = selected.reduce((sum, item) => sum + item.quantity, 0);
  const estimatedTotal = selected.reduce(
    (sum, item) => sum + item.quantity * Number(item.product.selling_price),
    0,
  );

  const whatsappMessage = [
    "Hello, I would like to request these products from " + storeName + ":",
    "",
    ...selected.map(({ product, quantity }) =>
      quantity + " × " + product.name + " (" + product.unit + ") — " +
      formatPrice(quantity * Number(product.selling_price), currency),
    ),
    "",
    "Estimated total: " + formatPrice(estimatedTotal, currency),
    "Please confirm availability, quantities and final prices before I proceed.",
  ].join("\n");

  const whatsappLink = whatsappPhone && selected.length > 0
    ? "https://wa.me/" + whatsappPhone + "?text=" + encodeURIComponent(whatsappMessage)
    : null;

  function changeQuantity(key: string, next: number) {
    setQuantities((current) => {
      const quantity = Math.max(0, Math.min(999, Math.floor(next)));
      const updated = { ...current };
      if (quantity === 0) {
        delete updated[key];
      } else {
        updated[key] = quantity;
      }
      return updated;
    });
  }

  return (
    <>
      <div className="public-store-product-grid">
        {products.map((product) => {
          const quantity = quantities[product.key] ?? 0;
          return (
            <article className="public-store-product" key={product.key}>
              <div className="public-store-product-mark" aria-hidden="true">◇</div>
              <div className="public-store-product-copy">
                <span>{product.category || "Product"}</span>
                <h3>{product.name}</h3>
                <p>Sold per {product.unit}</p>
              </div>
              <strong>{formatPrice(Number(product.selling_price), currency)}</strong>
              <div className="public-store-product-controls">
                {quantity === 0 ? (
                  <button
                    className="public-store-add-button"
                    type="button"
                    onClick={() => changeQuantity(product.key, 1)}
                    aria-label={"Add " + product.name + " to your request"}
                  >
                    Add to request <span aria-hidden="true">＋</span>
                  </button>
                ) : (
                  <div className="public-store-quantity" aria-label={"Quantity for " + product.name}>
                    <button
                      type="button"
                      onClick={() => changeQuantity(product.key, quantity - 1)}
                      aria-label={"Remove one " + product.name}
                    >
                      −
                    </button>
                    <output aria-live="polite">{quantity}</output>
                    <button
                      type="button"
                      onClick={() => changeQuantity(product.key, quantity + 1)}
                      aria-label={"Add one " + product.name}
                      disabled={quantity >= 999}
                    >
                      ＋
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {itemCount > 0 && (
        <aside className="public-store-request-summary" aria-live="polite">
          <div className="public-store-request-total">
            <span>{itemCount} item{itemCount === 1 ? "" : "s"} selected</span>
            <strong>Estimated total: {formatPrice(estimatedTotal, currency)}</strong>
            <small>The business must confirm availability and the final price.</small>
          </div>
          {whatsappLink ? (
            <a className="button button-primary" href={whatsappLink} target="_blank" rel="noreferrer">
              Send request on WhatsApp <span aria-hidden="true">↗</span>
            </a>
          ) : (
            <span className="public-store-contact-note">
              This business has not added a WhatsApp number yet.
            </span>
          )}
        </aside>
      )}
    </>
  );
}
