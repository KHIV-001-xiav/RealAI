"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ProductPhoto } from "@/components/product-photo";
import styles from "@/components/explore-marketplace.module.css";

export type ExploreBusiness = {
  organizationId: string;
  storeSlug: string;
  storeName: string;
  description: string;
  currency: string;
  productCount: number;
};

export type ExploreProduct = {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  sellingPrice: number;
  imagePath: string | null;
  storeName: string;
  storeSlug: string;
  currency: string;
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

export function ExploreMarketplace({
  businesses,
  products,
  productsError,
}: {
  businesses: ExploreBusiness[];
  products: ExploreProduct[];
  productsError: boolean;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");

  const categories = useMemo(() => {
    const available = products
      .map((product) => product.category?.trim())
      .filter((value): value is string => Boolean(value));
    return ["All", ...Array.from(new Set(available)).sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredProducts = useMemo(
    () => products.filter((product) => {
      const matchesSearch = !normalizedSearch || [
        product.name,
        product.category ?? "",
        product.storeName,
      ].some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
      const matchesCategory = category === "All" || product.category === category;
      return matchesSearch && matchesCategory;
    }),
    [products, normalizedSearch, category],
  );

  const filteredBusinesses = useMemo(
    () => businesses.filter((business) => {
      if (!normalizedSearch) return true;
      return [business.storeName, business.description]
        .some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
    }),
    [businesses, normalizedSearch],
  );

  return (
    <section className={styles.marketplace}>
      <div className={styles.directoryHeading}>
        <div>
          <p className="eyebrow">CUSTOMER DISCOVERY</p>
          <h2>Browse products</h2>
          <p>Search by product, category or business name.</p>
        </div>
        <span className={styles.resultCount}>{filteredProducts.length} products · {filteredBusinesses.length} businesses</span>
      </div>

      <div className={styles.searchPanel}>
        <label className={styles.searchLabel} htmlFor="xiav-explore-search">What are you looking for?</label>
        <div className={styles.searchRow}>
          <span className={styles.searchIcon} aria-hidden="true">⌕</span>
          <input
            id="xiav-explore-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Try rice, maize, furniture, building materials…"
            autoComplete="off"
          />
          {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search">×</button>}
        </div>
        <div className={styles.categoryFilters} aria-label="Filter products by category">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              className={category === item ? styles.categoryActive : styles.categoryButton}
              onClick={() => setCategory(item)}
              aria-pressed={category === item}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {productsError && (
        <div className={styles.inlineWarning} role="status">
          Some product information could not be loaded. The business directory is still available.
        </div>
      )}

      {filteredProducts.length > 0 ? (
        <div className={styles.productGrid}>
          {filteredProducts.map((product) => (
            <article className={styles.productCard} key={product.id}>
              <div className={styles.photoFrame}>
                {product.imagePath ? (
                  <ProductPhoto path={product.imagePath} name={product.name} className={styles.productPhoto} />
                ) : (
                  <div className={styles.photoPlaceholder}><span aria-hidden="true">◇</span><small>Seller photo not added</small></div>
                )}
              </div>
              <div className={styles.productDetails}>
                <span className={styles.productCategory}>{product.category || "General goods"}</span>
                <h3>{product.name}</h3>
                <p className={styles.sellerName}>Sold by {product.storeName}</p>
                <div className={styles.priceLine}>
                  <strong>{formatPrice(product.sellingPrice, product.currency)}</strong>
                  <span>per {product.unit}</span>
                </div>
                <Link className={styles.storeButton} href={"/store/" + product.storeSlug}>
                  View seller catalogue <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <span aria-hidden="true">⌕</span>
          <h3>{products.length === 0 ? "No published products yet" : "No products match that search"}</h3>
          <p>
            {products.length === 0
              ? "Businesses will appear here after they publish their storefront and add active products. You can return later as the network grows."
              : "Try another product name or choose a different category."}
          </p>
          {(search || category !== "All") && (
            <button type="button" className={styles.resetButton} onClick={() => { setSearch(""); setCategory("All"); }}>
              Clear filters
            </button>
          )}
        </div>
      )}

      <div className={styles.businessSection}>
        <div className={styles.businessHeading}>
          <div>
            <p className="eyebrow">PUBLISHED STOREFRONTS</p>
            <h2>Explore businesses</h2>
          </div>
          <span>{filteredBusinesses.length} visible</span>
        </div>
        {filteredBusinesses.length > 0 ? (
          <div className={styles.businessGrid}>
            {filteredBusinesses.map((business) => (
              <article className={styles.businessCard} key={business.organizationId}>
                <div className={styles.businessMark} aria-hidden="true">◇</div>
                <div className={styles.businessCopy}>
                  <h3>{business.storeName}</h3>
                  <p>{business.description || "Explore this business's published product catalogue."}</p>
                  <span>{business.productCount} active {business.productCount === 1 ? "product" : "products"}</span>
                </div>
                <Link href={"/store/" + business.storeSlug} aria-label={"View " + business.storeName + " catalogue"}>
                  Open store <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <p className={styles.businessEmpty}>
            {businesses.length === 0
              ? "No businesses have published a storefront yet."
              : "No business names or descriptions match your search."}
          </p>
        )}
      </div>

      <p className={styles.disclaimer}>
        XiAV discovery helps you find sellers. A catalogue listing is not a confirmed stock reservation or a completed purchase.
      </p>
    </section>
  );
}
