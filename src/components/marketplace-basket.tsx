"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createStorefrontOrderRequest } from "@/app/store/order-actions";
import { ProductPhoto } from "@/components/product-photo";
import { formatMoney } from "@/lib/money/currency";
import {
  MARKETPLACE_BASKET_EVENT,
  MARKETPLACE_BASKET_KEY,
  type MarketplaceBasketItem,
} from "@/components/marketplace-add-to-basket";

function readBasket(): MarketplaceBasketItem[] {
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_BASKET_KEY);
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is MarketplaceBasketItem =>
      Boolean(item) &&
      typeof item.productId === "string" &&
      typeof item.name === "string" &&
      typeof item.unit === "string" &&
      typeof item.sellingPrice === "number" &&
      Number.isFinite(item.sellingPrice) &&
      typeof item.currency === "string" &&
      typeof item.storeSlug === "string" &&
      typeof item.storeName === "string" &&
      typeof item.quantity === "number" &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0
    ).slice(0, 500);
  } catch {
    return [];
  }
}

function saveBasket(items: MarketplaceBasketItem[]) {
  window.localStorage.setItem(MARKETPLACE_BASKET_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(MARKETPLACE_BASKET_EVENT));
}

type SellerGroup = {
  storeSlug: string;
  storeName: string;
  currency: string;
  items: MarketplaceBasketItem[];
  subtotal: number;
};

type SubmissionResult = {
  storeSlug: string;
  storeName: string;
  ok: boolean;
  message: string;
  requestNumber?: string;
};

export function MarketplaceBasket() {
  const [basket, setBasket] = useState<MarketplaceBasketItem[]>([]);
  const [ready, setReady] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [buyerType, setBuyerType] = useState<"individual" | "business">("individual");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [requestKeys, setRequestKeys] = useState<Record<string, string>>({});
  const [results, setResults] = useState<SubmissionResult[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => setBasket(readBasket());
    refresh();
    setReady(true);
    window.addEventListener("storage", refresh);
    window.addEventListener(MARKETPLACE_BASKET_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(MARKETPLACE_BASKET_EVENT, refresh);
    };
  }, []);

  const groups = useMemo<SellerGroup[]>(() => {
    const bySeller = new Map<string, MarketplaceBasketItem[]>();
    for (const item of basket) {
      const group = bySeller.get(item.storeSlug) ?? [];
      group.push(item);
      bySeller.set(item.storeSlug, group);
    }
    return Array.from(bySeller.entries()).map(([storeSlug, items]) => ({
      storeSlug,
      storeName: items[0]?.storeName ?? storeSlug,
      currency: items[0]?.currency ?? "UGX",
      items,
      subtotal: items.reduce((sum, item) => sum + item.quantity * item.sellingPrice, 0),
    }));
  }, [basket]);

  const itemCount = basket.reduce((sum, item) => sum + item.quantity, 0);
  const sellerCount = groups.length;

  function updateQuantity(productId: string, storeSlug: string, quantity: number) {
    const next = basket
      .map((item) => item.productId === productId && item.storeSlug === storeSlug
        ? { ...item, quantity: Math.max(0, Math.min(1_000_000, Math.round(quantity * 1000) / 1000)) }
        : item)
      .filter((item) => item.quantity > 0);
    try {
      saveBasket(next);
      setBasket(next);
      setRequestKeys({});
      setResults([]);
      setError("");
    } catch {
      setError("Your browser could not update the basket. Check available storage and try again.");
    }
  }

  function clearBasket() {
    try {
      saveBasket([]);
      setBasket([]);
      setRequestKeys({});
      setResults([]);
      setError("");
    } catch {
      setError("Your browser could not clear the basket.");
    }
  }

  async function submitRequests(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || groups.length === 0 || !consent) return;
    if (groups.some((group) => group.items.length > 50)) {
      setError("A purchase request can contain up to 50 different products from each seller.");
      return;
    }

    setSubmitting(true);
    setError("");
    setResults([]);

    const nextKeys = { ...requestKeys };
    const remaining = [...basket];
    const completed: SubmissionResult[] = [];

    try {
      for (const group of groups) {
        const key = nextKeys[group.storeSlug] ?? globalThis.crypto.randomUUID();
        nextKeys[group.storeSlug] = key;
        setRequestKeys({ ...nextKeys });

        const note = [
          buyerType === "business" ? "Buyer type: business / bulk purchase." : "Buyer type: individual purchase.",
          customerNote.trim(),
        ].filter(Boolean).join("\n").slice(0, 1000);

        try {
          const response = await createStorefrontOrderRequest({
            storeSlug: group.storeSlug,
            requestKey: key,
            customerName,
            customerPhone,
            customerNote: note,
            lines: group.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
            })),
          });

          completed.push({
            storeSlug: group.storeSlug,
            storeName: group.storeName,
            ok: response.ok,
            message: response.message,
            requestNumber: response.requestNumber,
          });

          if (response.ok) {
            for (let index = remaining.length - 1; index >= 0; index -= 1) {
              if (remaining[index].storeSlug === group.storeSlug) remaining.splice(index, 1);
            }
            delete nextKeys[group.storeSlug];
          }
        } catch {
          completed.push({
            storeSlug: group.storeSlug,
            storeName: group.storeName,
            ok: false,
            message: "XiAV could not confirm this seller's response. You can retry without duplicating a request.",
          });
        }
      }

      try {
        saveBasket(remaining);
      } catch {
        setError("Some requests were sent, but XiAV could not update the saved basket. Refresh before retrying.");
      }
      setBasket(remaining);
      setRequestKeys(nextKeys);
      setResults(completed);
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return <main className="public-store-page marketplace-basket-page"><p className="public-store-description">Loading your basket…</p></main>;
  }

  return (
    <main className="public-store-page marketplace-basket-page">
      <nav className="public-store-nav">
        <Link href="/marketplace" aria-label="Back to XiAV marketplace" className="brand-lockup">
          <span className="marketplace-brand-mark">◇</span>
          <strong>XiAV</strong>
        </Link>
        <Link className="public-store-powered" href="/marketplace">← Continue shopping</Link>
        <span className="public-store-powered">Your basket · {itemCount} items</span>
      </nav>

      <section className="public-store-hero marketplace-basket-hero">
        <p className="eyebrow">YOUR XIAV BASKET</p>
        <h1>One basket.<br />Several local businesses.</h1>
        <p className="public-store-description">
          Request products from more than one seller in one step. XiAV sends each seller a separate request so every business can confirm its own stock, price and delivery.
        </p>
      </section>

      <section className="public-store-catalogue marketplace-basket-content">
        {basket.length === 0 ? (
          <div className="public-store-empty">
            <h2>{results.some((result) => result.ok) ? "Your requests have been sent" : "Your basket is empty"}</h2>
            <p>{results.some((result) => result.ok) ? "Successful seller requests have been removed from your basket. You can continue shopping or review any requests that still need attention." : "Browse products from published XiAV businesses and add what you need. You can shop without creating an account."}</p>
            <Link className="button button-primary" href="/marketplace">Explore the marketplace</Link>
          </div>
        ) : (
          <div className="marketplace-basket-layout">
            <div className="marketplace-basket-sellers">
              {groups.map((group) => (
                <section className="marketplace-basket-seller" key={group.storeSlug}>
                  <div className="marketplace-basket-seller-heading">
                    <div>
                      <p className="eyebrow">SELLER</p>
                      <h2>{group.storeName}</h2>
                      <span>{group.items.length} product{group.items.length === 1 ? "" : "s"} · {group.currency}</span>
                    </div>
                    <Link href={"/store/" + encodeURIComponent(group.storeSlug)}>View store ↗</Link>
                  </div>
                  {group.items.map((item) => (
                    <article className="marketplace-basket-item" key={item.storeSlug + ":" + item.productId}>
                      {item.imagePath ? (
                        <ProductPhoto path={item.imagePath} name={item.name} className="marketplace-basket-photo" />
                      ) : (
                        <div className="marketplace-basket-photo marketplace-basket-no-photo">◇</div>
                      )}
                      <div className="marketplace-basket-item-copy">
                        <strong>{item.name}</strong>
                        <span>Listed {formatMoney(item.sellingPrice, item.currency)} per {item.unit}</span>
                        <div className="marketplace-quantity-controls">
                          <button type="button" onClick={() => updateQuantity(item.productId, item.storeSlug, item.quantity - 1)} disabled={submitting} aria-label={"Reduce " + item.name}>−</button>
                          <input
                            aria-label={"Quantity of " + item.name}
                            type="number"
                            min="0"
                            max="1000000"
                            step="0.001"
                            value={item.quantity}
                            onChange={(event) => updateQuantity(item.productId, item.storeSlug, Number(event.target.value))}
                            disabled={submitting}
                          />
                          <button type="button" onClick={() => updateQuantity(item.productId, item.storeSlug, item.quantity + 1)} disabled={submitting || item.quantity >= 1_000_000} aria-label={"Increase " + item.name}>＋</button>
                          <button className="marketplace-remove-item" type="button" onClick={() => updateQuantity(item.productId, item.storeSlug, 0)} disabled={submitting}>Remove</button>
                        </div>
                      </div>
                      <strong className="marketplace-basket-line-total">{formatMoney(item.quantity * item.sellingPrice, item.currency)}</strong>
                    </article>
                  ))}
                  <div className="marketplace-basket-subtotal">
                    <span>Estimated seller subtotal</span>
                    <strong>{formatMoney(group.subtotal, group.currency)}</strong>
                  </div>
                  <p className="marketplace-basket-disclaimer">Estimate only. This seller confirms current stock, final price, bulk discounts and delivery separately.</p>
                </section>
              ))}
              <button type="button" className="marketplace-clear-basket" onClick={clearBasket} disabled={submitting}>Clear basket</button>
            </div>

            <aside className="marketplace-basket-checkout">
              <p className="eyebrow">SEND PURCHASE REQUESTS</p>
              <h2>Where can sellers reach you?</h2>
              <p className="marketplace-basket-disclaimer">No account is required. Your contact details and selected products are shared only with the sellers you request.</p>
              <form className="public-store-request-form" onSubmit={submitRequests}>
                <label className="field">
                  Buying as
                  <select value={buyerType} onChange={(event) => setBuyerType(event.target.value === "business" ? "business" : "individual")} disabled={submitting}>
                    <option value="individual">Individual customer</option>
                    <option value="business">Business / wholesale buyer</option>
                  </select>
                </label>
                <label className="field">
                  Your name
                  <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} minLength={2} maxLength={120} autoComplete="name" required disabled={submitting}/>
                </label>
                <label className="field">
                  Phone number
                  <input type="tel" inputMode="tel" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="256772123456" pattern="[+0-9() -]{8,24}" maxLength={24} autoComplete="tel" required disabled={submitting}/>
                  <span className="field-help">Include your country code, for example 256 for Uganda.</span>
                </label>
                <label className="field">
                  Note for sellers (optional)
                  <textarea value={customerNote} onChange={(event) => setCustomerNote(event.target.value)} rows={3} maxLength={900} placeholder="Delivery area, preferred collection time or quantity requirements…" disabled={submitting}/>
                </label>
                <label className="public-store-consent">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required disabled={submitting}/>
                  <span>I agree to share these details with each selected seller so they can respond to my request.</span>
                </label>
                {error && <div className="public-store-result public-store-result-error" role="alert"><p>{error}</p></div>}
                <button className="button button-primary public-store-submit" type="submit" disabled={submitting || !consent}>
                  {submitting ? "Sending seller requests…" : "Send requests to " + sellerCount + " seller" + (sellerCount === 1 ? "" : "s")}
                </button>
                <p className="public-store-form-disclaimer">This sends purchase requests, not confirmed orders. No payment is collected here. Each seller will confirm availability and final terms.</p>
              </form>
            </aside>
          </div>
        )}
        {results.length > 0 && (
          <section className="marketplace-request-results" aria-live="polite">
            <h2>Seller responses</h2>
            {results.map((result) => (
              <article className={result.ok ? "marketplace-request-result is-success" : "marketplace-request-result is-error"} key={result.storeSlug}>
                <div>
                  <strong>{result.storeName}</strong>
                  {result.requestNumber && <span>Reference: {result.requestNumber}</span>}
                  <p>{result.message}</p>
                </div>
                <strong>{result.ok ? "Sent" : "Not sent"}</strong>
              </article>
            ))}
          </section>
        )}
      </section>
      <footer className="public-store-footer">
        <span>Buy with clarity. Sellers confirm before payment.</span>
        <Link href="/marketplace">Back to marketplace</Link>
      </footer>
    </main>
  );
}
