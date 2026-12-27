import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { ProductPhoto } from "@/components/product-photo";
import { formatMoney, resolveCurrency } from "@/lib/money/currency";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ q?: string; category?: string }>;

type StoreRow = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string | null;
  currency: string;
};

type ProductRow = {
  id: string;
  organization_id: string;
  name: string;
  category: string | null;
  unit: string;
  selling_price: number | string;
  image_path: string | null;
};

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export default async function MarketplacePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const category = typeof params.category === "string" ? params.category.trim().slice(0, 60) : "";

  let stores: StoreRow[] = [];
  let products: ProductRow[] = [];
  let unavailable = false;

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      const storeResult = await supabase
        .from("storefront_settings")
        .select("organization_id,store_slug,store_name,description,currency")
        .eq("is_published", true)
        .order("store_name", { ascending: true })
        .limit(200);

      if (storeResult.error) throw storeResult.error;
      stores = (storeResult.data ?? []) as StoreRow[];
      const organizationIds = stores.map((store) => store.organization_id).filter(Boolean);

      if (organizationIds.length) {
        let productQuery = supabase
          .from("products")
          .select("id,organization_id,name,category,unit,selling_price,image_path")
          .in("organization_id", organizationIds)
          .eq("is_active", true)
          .order("name", { ascending: true })
          .limit(200);

        if (query) productQuery = productQuery.ilike("name", "%" + escapeLike(query) + "%");
        if (category) productQuery = productQuery.ilike("category", category);

        const productResult = await productQuery;
        if (productResult.error) throw productResult.error;
        products = (productResult.data ?? []) as ProductRow[];
      }
    } catch {
      unavailable = true;
    }
  } else {
    unavailable = true;
  }

  const storesByOrganization = new Map(stores.map((store) => [store.organization_id, store]));
  const categories = Array.from(new Set(
    products.map((product) => product.category).filter((value): value is string => Boolean(value)),
  )).sort((a, b) => a.localeCompare(b));

  return (
    <main className="public-store-page marketplace-page">
      <nav className="public-store-nav">
        <Link href="/" aria-label="XiAV home" className="brand-lockup">
          <span className="marketplace-brand-mark">◇</span>
          <strong>XiAV</strong>
        </Link>
        <span className="public-store-powered">Open marketplace · No account needed to browse</span>
        <Link className="button button-primary button-small" href="/signup">Sell on XiAV</Link>
      </nav>

      <section className="public-store-hero marketplace-hero">
        <span className="public-store-badge"><i /> BUY FROM BUSINESSES</span>
        <p className="eyebrow">THE XIAV MARKETPLACE</p>
        <h1>Find what you need.<br />Connect with the right seller.</h1>
        <p className="public-store-description">
          Search products from published XiAV businesses. Compare listed prices, see real seller photos and send a purchase request directly to the business.
        </p>
        <form className="marketplace-search" action="/marketplace" method="get">
          <label className="sr-only" htmlFor="marketplace-query">Search products</label>
          <input id="marketplace-query" name="q" defaultValue={query} placeholder="What are you looking for?" maxLength={100} />
          <button className="button button-primary" type="submit">Search products</button>
        </form>
        <p className="marketplace-access-note">Browse freely. Sign-in is not required to discover products.</p>
      </section>

      <section className="public-store-catalogue marketplace-results">
        <div className="public-store-section-heading">
          <div>
            <p className="eyebrow">{query ? "SEARCH RESULTS" : "DISCOVER"}</p>
            <h2>{query ? 'Products matching "' + query + '"' : "Products from XiAV businesses"}</h2>
          </div>
          <span>{products.length} product{products.length === 1 ? "" : "s"}</span>
        </div>

        {categories.length > 0 && (
          <div className="marketplace-categories" aria-label="Product categories">
            <Link className={!category ? "marketplace-category active" : "marketplace-category"} href={query ? "/marketplace?q=" + encodeURIComponent(query) : "/marketplace"}>All categories</Link>
            {categories.map((item) => {
              const href = "/marketplace?" + (query ? "q=" + encodeURIComponent(query) + "&" : "") + "category=" + encodeURIComponent(item);
              return <Link key={item} className={category === item ? "marketplace-category active" : "marketplace-category"} href={href}>{item}</Link>;
            })}
          </div>
        )}

        {unavailable ? (
          <div className="public-store-empty">
            <h3>The marketplace is temporarily unavailable</h3>
            <p>Please try again shortly. No sample or invented listings are shown.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="public-store-empty">
            <h3>{query || category ? "No matching products yet" : "The marketplace is getting ready"}</h3>
            <p>{query || category ? "Try a different search or browse all categories." : "When businesses publish their storefronts and products, their real listings will appear here."}</p>
            {(query || category) && <Link className="button button-secondary" href="/marketplace">Clear search</Link>}
          </div>
        ) : (
          <div className="public-store-product-grid">
            {products.map((product) => {
              const store = storesByOrganization.get(product.organization_id);
              if (!store) return null;
              return (
                <article className="public-store-product marketplace-product" key={product.id}>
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
                  <strong>{formatMoney(Number(product.selling_price), resolveCurrency(store.currency))}</strong>
                  <p className="marketplace-seller-name">Sold by {store.store_name}</p>
                  <Link className="public-store-add-button marketplace-view-store" href={"/store/" + encodeURIComponent(store.store_slug)}>
                    View seller and request <span aria-hidden="true">→</span>
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer className="public-store-footer">
        <span>Compare real listings. Contact the seller. Decide with confidence.</span>
        <Link href="/">Powered by XiAV</Link>
      </footer>
    </main>
  );
}
