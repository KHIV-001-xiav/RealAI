"use client";

import { useEffect, useState } from "react";

export type MarketplaceBasketItem = {
  productId: string;
  name: string;
  unit: string;
  sellingPrice: number;
  currency: string;
  storeSlug: string;
  storeName: string;
  imagePath: string | null;
  quantity: number;
};

export const MARKETPLACE_BASKET_KEY = "xiav-marketplace-basket-v1";
export const MARKETPLACE_BASKET_EVENT = "xiav-marketplace-basket-updated";

function readBasket(): MarketplaceBasketItem[] {
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_BASKET_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is MarketplaceBasketItem =>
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

export function MarketplaceBasketLink() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const refresh = () => setCount(readBasket().reduce((sum, item) => sum + item.quantity, 0));
    refresh();
    window.addEventListener(MARKETPLACE_BASKET_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(MARKETPLACE_BASKET_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return (
    <a className="marketplace-basket-link" href="/marketplace/basket" aria-label={"Open basket, " + count + " items"}>
      <span aria-hidden="true">▣</span>
      <span>Basket</span>
      <strong>{count > 99 ? "99+" : count}</strong>
    </a>
  );
}

export function MarketplaceAddToBasket({
  productId,
  name,
  unit,
  sellingPrice,
  currency,
  storeSlug,
  storeName,
  imagePath,
}: Omit<MarketplaceBasketItem, "quantity">) {
  const [added, setAdded] = useState(false);
  const [message, setMessage] = useState("");

  function add() {
    const basket = readBasket();
    const existing = basket.find((item) => item.productId === productId && item.storeSlug === storeSlug);
    if (existing) {
      existing.quantity = Math.min(1_000_000, Math.round((existing.quantity + 1) * 1000) / 1000);
    } else {
      const sellerItems = basket.filter((item) => item.storeSlug === storeSlug);
      if (sellerItems.length >= 50) {
        setMessage("A basket can contain up to 50 different products from one seller.");
        return;
      }
      basket.push({
        productId, name, unit, sellingPrice, currency, storeSlug, storeName,
        imagePath, quantity: 1,
      });
    }

    try {
      window.localStorage.setItem(MARKETPLACE_BASKET_KEY, JSON.stringify(basket));
      window.dispatchEvent(new Event(MARKETPLACE_BASKET_EVENT));
      setAdded(true);
      setMessage(existing ? "Quantity increased in your basket." : "Added to your basket.");
    } catch {
      setMessage("Your browser could not save the basket. Check available storage and try again.");
    }
  }

  return (
    <div className="marketplace-add-control">
      <button className="marketplace-add-button" type="button" onClick={add}>
        {added ? "Add another" : "Add to basket"} <span aria-hidden="true">＋</span>
      </button>
      {message && <span className="marketplace-add-feedback" role="status">{message}</span>}
    </div>
  );
}
