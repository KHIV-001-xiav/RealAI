import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { ProductPhoto } from "@/components/product-photo";
import { formatMoney, resolveCurrency } from "@/lib/money/currency";
import { MarketplaceAddToBasket, MarketplaceBasketLink } from "@/components/marketplace-add-to-basket";
import { MarketplaceSearchForm } from "@/components/marketplace-search-form";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{
  q?: string;
  category?: string;
  seller?: string;
  currency?: string;
  sort?: string;
}>;

type StoreRow = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string | null;
  whatsapp_phone: string | null;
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

function uniqueProducts(rows: ProductRow[]): ProductRow[] {
  const byId = new Map<string, ProductRow>();
  for (const row of rows) byId.set(row.id, row);
  return Array.from(byId.values());
}

export default async function MarketplacePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const category = typeof params.category === "string" ? params.category.trim().slice(0, 60) : "";
  const sellerSlug = typeof params.seller === "string" ? params.seller.trim().slice(0, 80) : "";
  const requestedCurrency = typeof params.currency === "string" ? params.currency.trim().toUpperCase() : "";
  const requestedSort = params.sort === "price-low" || params.sort === "price-high" ? params.sort : "relevance";

  let stores: StoreRow[] = [];
  let products: ProductRow[] = [];
  let categories: string[] = [];
  let currencies: string[] = [];
  let unavailable = false;

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      const storeResult = await supabase
        .from("storefront_settings")
        .select("organization_id,store_slug,store_name,description,whatsapp_phone,currency")
        .eq("is_published", true)
        .order("store_name", { ascending: true })
        .limit(200);

      if (storeResult.error) throw storeResult.error;
      stores = (storeResult.data ?? []) as StoreRow[];
      currencies = Array.from(new Set(stores.map((store) => resolveCurrency(store.currency)))).sort();

      const organizationIds = stores.map((store) => store.organization_id).filter(Boolean);
      if (organizationIds.length) {
        const categoryResult = await supabase
          .from("products")
          .select("category,organization_id")
          .in("organization_id", organizationIds)
          .eq("is_active", true)
          .limit(500);
        if (categoryResult.error) throw categoryResult.error;
        categories = Array.from(new Set(
          (categoryResult.data ?? [])
            .map((row) => typeof row.category === "string" ? row.category.trim() : "")
            .filter(Boolean),
        )).sort((a, b) => a.localeCompare(b));

        let eligibleStores = stores;
        if (sellerSlug) eligibleStores = eligibleStores.filter((store) => store.store_slug === sellerSlug);
        if (requestedCurrency && currencies.includes(requestedCurrency)) {
          eligibleStores = eligibleStores.filter((store) => resolveCurrency(store.currency) === requestedCurrency);
        }
        const eligibleIds = eligibleStores.map((store) => store.organization_id);
        const queryPattern = query ? "%" + escapeLike(query) + "%" : "";

        const load = async (field?: "name" | "category", orgIds = eligibleIds): Promise<ProductRow[]> => {
          if (!orgIds.length) return [];
          let request = supabase
            .from("products")
            .select("id,organization_id,name,category,unit,selling_price,image_path")
            .in("organization_id", orgIds)
            .eq("is_active", true)
            .limit(200);
          if (category) request = request.ilike("category", category);
          if (field && queryPattern) request = request.ilike(field, queryPattern);
          if (!field) request = request.order("name", { ascending: true });
          const result = await request;
          if (result.error) throw result.error;
          return (result.data ?? []) as ProductRow[];
        };

        if (query) {
          const sellerMatches = eligibleStores.filter((store) =>
            store.store_name.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
            (store.description ?? "").toLocaleLowerCase().includes(query.toLocaleLowerCase()),
          );
          const [nameMatches, categoryMatches, sellerProducts] = await Promise.all([
            load("name"),
            load("category"),
            sellerMatches.length ? load(undefined, sellerMatches.map((store) => store.organization_id)) : Promise.resolve([]),
          ]);
          products = uniqueProducts([...nameMatches, ...categoryMatches, ...sellerProducts]);
        } else {
          products = await load();
        }

        if (requestedSort === "price-low" || requestedSort === "price-high") {
          // Never compare unlike currencies. A currency filter must be selected first.
          if (requestedCurrency && currencies.includes(requestedCurrency)) {
            products.sort((a, b) => {
              const difference = Number(a.selling_price) - Number(b.selling_price);
              return requestedSort === "price-low" ? difference : -difference;
            });
          } else {
            products.sort((a, b) => a.name.localeCompare(b.name));
          }
        } else {
          products.sort((a, b) => a.name.localeCompare(b.name));
        }
      }
    } catch {
      unavailable = true;
    }
  } else {
    unavailable = true;
  }

  const storesByOrganization = new Map(stores.map((store) => [store.organization_id, store]));
  const selectedSeller = stores.find((store) => store.store_slug === sellerSlug);
  const effectiveSort = requestedCurrency && currencies.includes(requestedCurrency)
    ? requestedSort
    : "relevance";

  return (
    <main className="public-store-page marketplace-page">
      <nav className="public-store-nav">
        <Link href="/" aria-label="XiAV home" className="brand-lockup">
          <span className="marketplace-brand-mark">◇</span>
          <strong>XiAV</strong>
        </Link>
        <span className="public-store-powered">Open marketplace · Browse without an account</span>
        <MarketplaceBasketLink />
        <Link className="button button-primary button-small" href="/signup">Sell on XiAV</Link>
      </nav>

      <section className="public-store-hero marketplace-hero">
        <span className="public-store-badge"><i /> BUY FROM BUSINESSES</span>
        <p className="eyebrow">THE XIAV MARKETPLACE</p>
        <h1>Find what you need.<br />Connect with the right seller.</h1>
        <p className="public-store-description">
          Discover products from published XiAV businesses. Compare real listings and contact sellers for personal purchases or bulk orders.
        </p>
        <MarketplaceSearchForm initialQuery={query} />
        <p className="marketplace-access-note">Browse freely. Sign in only when you need an account for a later feature.</p>
      </section>

      <section className="public-store-catalogue marketplace-results">
        <div className="public-store-section-heading">
          <div>
            <p className="eyebrow">{query || category || sellerSlug ? "YOUR RESULTS" : "DISCOVER"}</p>
            <h2>{query ? 'Matches for "' + query + '"' : selectedSeller ? selectedSeller.store_name : "Products from XiAV businesses"}</h2>
          </div>
          <span>{products.length} product{products.length === 1 ? "" : "s"}</span>
        </div>

        <form className="marketplace-filter-form" action="/marketplace" method="get">
          {query && <input type="hidden" name="q" value={query} />}
          <label>
            <span>Category</span>
            <select name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span>Seller</span>
            <select name="seller" defaultValue={sellerSlug}>
              <option value="">All businesses</option>
              {stores.map((store) => <option key={store.store_slug} value={store.store_slug}>{store.store_name}</option>)}
            </select>
          </label>
          <label>
            <span>Currency</span>
            <select name="currency" defaultValue={requestedCurrency}>
              <option value="">All currencies</option>
              {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span>Sort</span>
            <select name="sort" defaultValue={effectiveSort}>
              <option value="relevance">Product name</option>
              <option value="price-low" disabled={!requestedCurrency || !currencies.includes(requestedCurrency)}>Lowest price</option>
              <option value="price-high" disabled={!requestedCurrency || !currencies.includes(requestedCurrency)}>Highest price</option>
            </select>
          </label>
          <button className="button button-secondary marketplace-filter-submit" type="submit">Apply filters</button>
        </form>
        <p className="marketplace-bulk-note">Buying for yourself or sourcing for a business? Select the quantity on a seller's storefront and request a quote. Sellers confirm availability, bulk pricing and delivery.</p>

        {unavailable ? (
          <div className="public-store-empty">
            <h3>The marketplace is temporarily unavailable</h3>
            <p>Please try again shortly. XiAV will not substitute sample or invented listings.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="public-store-empty">
            <h3>{query || category || sellerSlug ? "No matching products yet" : "The marketplace is getting ready"}</h3>
            <p>{query || category || sellerSlug ? "Try another product, seller or category, or clear your filters." : "Products appear here when businesses publish their storefronts and active listings."}</p>
            {(query || category || sellerSlug || requestedCurrency) && <Link className="button button-secondary" href="/marketplace">Clear filters</Link>}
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
                  <div className="marketplace-seller-details">
                    <p className="marketplace-seller-name">Sold by {store.store_name}</p>
                    {store.description && <p className="marketplace-seller-description">{store.description}</p>}
                  </div>
                  <MarketplaceAddToBasket
                    productId={product.id}
                    name={product.name}
                    unit={product.unit}
                    sellingPrice={Number(product.selling_price)}
                    currency={resolveCurrency(store.currency)}
                    storeSlug={store.store_slug}
                    storeName={store.store_name}
                    imagePath={product.image_path}
                  />
                  {store.whatsapp_phone && (
                    <a
                      className="marketplace-whatsapp-link"
                      href={"https://wa.me/" + store.whatsapp_phone + "?text=" + encodeURIComponent(
                        "Hello " + store.store_name + ", I am interested in " + product.name +
                        ". Is it available? Please confirm the current price and delivery or collection options."
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ask seller on WhatsApp <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  <Link className="marketplace-view-store-link" href={"/store/" + encodeURIComponent(store.store_slug)}>
                    View seller storefront <span aria-hidden="true">→</span>
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer className="public-store-footer">
        <span>Compare genuine listings. Contact sellers. Decide with confidence.</span>
        <Link href="/">Powered by XiAV</Link>
      </footer>
    </main>
  );
}
