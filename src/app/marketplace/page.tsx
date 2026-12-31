import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import "./marketplace.css";

export const dynamic = "force-dynamic";

type SearchParams = { q?: string; view?: string; category?: string; area?: string };
type Listing = {
  id: string;
  organization_id: string;
  product_name: string;
  product_category: string;
  product_unit: string;
  product_image_path: string;
  product_image_url?: string;
  available_quantity: number | string;
  minimum_order_quantity: number | string;
  asking_price: number | string;
  currency: string;
  lead_time_days: number;
  updated_at: string;
};
type Seller = {
  organization_id: string;
  public_name: string;
  about: string;
  district: string;
  city: string;
  country_code: string;
  verification_status: string;
};
type Store = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string;
  currency: string;
};

function formatMoney(value: number | string, currency: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Price unavailable";
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: currency || "UGX",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency || "UGX"} ${amount.toLocaleString("en-UG")}`;
  }
}

function freshLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Availability to be confirmed";
  const ageHours = (Date.now() - date.getTime()) / 3_600_000;
  if (ageHours <= 24) return "Availability updated today";
  if (ageHours <= 72) return "Availability updated recently";
  return "Confirm availability with seller";
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim().toLowerCase();
  const view = ["all", "shop", "wholesale"].includes(params.view ?? "") ? params.view ?? "all" : "all";
  const requestedCategory = (params.category ?? "").trim();
  const area = (params.area ?? "").trim().toLowerCase();

  let listings: Listing[] = [];
  let sellers: Seller[] = [];
  let stores: Store[] = [];
  let unavailable = false;

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      const sellerResult = await supabase
        .from("business_network_profiles")
        .select("organization_id,public_name,about,district,city,country_code,verification_status")
        .eq("is_published", true)
        .eq("verification_status", "verified")
        .order("public_name", { ascending: true })
        .limit(120);
      if (sellerResult.error) throw sellerResult.error;
      sellers = (sellerResult.data ?? []) as Seller[];
      const organizationIds = sellers.map((seller) => seller.organization_id);

      if (organizationIds.length) {
        const [listingResult, storeResult] = await Promise.all([
          supabase
            .from("business_supply_listings")
            .select("id,organization_id,product_name,product_category,product_unit,product_image_path,available_quantity,minimum_order_quantity,asking_price,currency,lead_time_days,updated_at")
            .in("organization_id", organizationIds)
            .eq("is_active", true)
            .order("updated_at", { ascending: false })
            .limit(120),
          supabase
            .from("storefront_settings")
            .select("organization_id,store_slug,store_name,description,currency")
            .in("organization_id", organizationIds)
            .eq("is_published", true),
        ]);
        if (listingResult.error) throw listingResult.error;
        if (storeResult.error) throw storeResult.error;
        stores = (storeResult.data ?? []) as Store[];
        listings = ((listingResult.data ?? []) as Listing[]).map((row) => ({
          ...row,
          product_image_url: row.product_image_path
            ? supabase.storage.from("product-images").getPublicUrl(row.product_image_path).data.publicUrl
            : "",
        }));
      }
    } catch {
      unavailable = true;
    }
  }

  const sellerById = new Map(sellers.map((seller) => [seller.organization_id, seller]));
  const storeById = new Map(stores.map((store) => [store.organization_id, store]));
  const categories = [...new Set(listings.map((listing) => listing.product_category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));

  const filteredListings = listings.filter((listing) => {
    const seller = sellerById.get(listing.organization_id);
    const matchesText = !query || [
      listing.product_name,
      listing.product_category,
      seller?.public_name,
      seller?.district,
      seller?.city,
    ].some((value) => (value ?? "").toLowerCase().includes(query));
    const matchesArea = !area || [seller?.district, seller?.city].some((value) => (value ?? "").toLowerCase().includes(area));
    const matchesCategory = !requestedCategory || listing.product_category === requestedCategory;
    return matchesText && matchesArea && matchesCategory;
  });

  const storeCards = sellers.filter((seller) => {
    const store = storeById.get(seller.organization_id);
    if (!store) return false;
    return !query || [
      seller.public_name,
      seller.district,
      seller.city,
      store.store_name,
      store.description,
    ].some((value) => (value ?? "").toLowerCase().includes(query));
  }).filter((seller) => !area || [seller.district, seller.city].some((value) => (value ?? "").toLowerCase().includes(area)));

  return (
    <main className="marketplace-page">
      <header className="marketplace-nav">
        <Link className="marketplace-brand" href="/" aria-label="XiAV home">
          <span className="marketplace-brand-mark">◇</span>
          <span>XiAV <b>Marketplace</b></span>
        </Link>
        <nav aria-label="Marketplace account">
          <Link href="/login">Sign in</Link>
          <Link className="marketplace-nav-cta" href="/signup">List your business</Link>
        </nav>
      </header>

      <section className="marketplace-hero">
        <p className="marketplace-eyebrow">A CONNECTED MARKETPLACE FOR LOCAL BUSINESS</p>
        <h1>Find products.<br /><span>Find suppliers.</span> Trade.</h1>
        <p className="marketplace-hero-copy">
          Shop from verified local businesses or discover suppliers for your next restock.
          Real listings, seller-owned stock and clear trade terms.
        </p>
        <form className="marketplace-search" action="/marketplace" method="get">
          <label className="marketplace-search-label" htmlFor="marketplace-query">Search products, shops or suppliers</label>
          <div className="marketplace-search-row">
            <input id="marketplace-query" name="q" defaultValue={params.q ?? ""} placeholder="Try cooking oil, shoes or a supplier in Mbale" />
            <input type="hidden" name="view" value={view} />
            {requestedCategory ? <input type="hidden" name="category" value={requestedCategory} /> : null}
            {area ? <input type="hidden" name="area" value={area} /> : null}
            <button type="submit">Search</button>
          </div>
        </form>
        <div className="marketplace-mode-tabs" aria-label="Marketplace mode">
          <Link className={view === "all" ? "active" : ""} href="/marketplace">All marketplace</Link>
          <Link className={view === "shop" ? "active" : ""} href="/marketplace?view=shop">Shop</Link>
          <Link className={view === "wholesale" ? "active" : ""} href="/marketplace?view=wholesale">Wholesale</Link>
        </div>
      </section>

      {unavailable ? (
        <section className="marketplace-empty">
          <span className="marketplace-empty-icon">◇</span>
          <h2>Marketplace listings are temporarily unavailable</h2>
          <p>XiAV could not load the live marketplace records. No sample stock or prices are being displayed.</p>
          <Link href="/feedback">Tell us what happened</Link>
        </section>
      ) : (
        <>
          <section className="marketplace-filter-bar" aria-label="Marketplace filters">
            <form action="/marketplace" method="get">
              <input type="hidden" name="q" value={params.q ?? ""} />
              <input type="hidden" name="view" value={view} />
              <label>
                Category
                <select name="category" defaultValue={requestedCategory}>
                  <option value="">All categories</option>
                  {categories.map((category) => <option value={category} key={category}>{category}</option>)}
                </select>
              </label>
              <label>
                Area
                <input name="area" defaultValue={params.area ?? ""} placeholder="District or town" />
              </label>
              <button type="submit">Apply filters</button>
              <Link href={`/marketplace?view=${view}`}>Clear</Link>
            </form>
          </section>

          {(view === "all" || view === "shop") ? (
            <section className="marketplace-section">
              <div className="marketplace-section-heading">
                <div>
                  <p className="marketplace-eyebrow">DISCOVER LOCAL STORES</p>
                  <h2>Shop verified businesses</h2>
                </div>
                <span>{storeCards.length} stores</span>
              </div>
              {storeCards.length ? (
                <div className="marketplace-store-grid">
                  {storeCards.map((seller) => {
                    const store = storeById.get(seller.organization_id)!;
                    const count = listings.filter((listing) => listing.organization_id === seller.organization_id).length;
                    return (
                      <article className="marketplace-store-card" key={seller.organization_id}>
                        <div className="marketplace-store-avatar">{store.store_name.trim().slice(0, 1).toUpperCase()}</div>
                        <div className="marketplace-card-body">
                          <div className="marketplace-verified">✓ Verified business</div>
                          <h3>{store.store_name}</h3>
                          <p>{seller.city || seller.district || seller.country_code}</p>
                          <small>{count} marketplace supply listings</small>
                          <Link href={`/store/${store.store_slug}`}>Visit store <span aria-hidden="true">→</span></Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="marketplace-muted">No verified public stores match this search yet.</p>
              )}
            </section>
          ) : null}

          {(view === "all" || view === "wholesale") ? (
            <section className="marketplace-section">
              <div className="marketplace-section-heading">
                <div>
                  <p className="marketplace-eyebrow">LIVE SUPPLY FROM BUSINESS CATALOGUES</p>
                  <h2>Find products and suppliers</h2>
                </div>
                <span>{filteredListings.length} listings</span>
              </div>
              {view === "wholesale" ? (
                <div className="marketplace-wholesale-action">
                  <div>
                    <strong>Buying in bulk?</strong>
                    <p>Post your requirements, receive supplier quotations and confirm trade terms in XiAV.</p>
                  </div>
                  <Link className="marketplace-card-link" href="/dashboard/marketplace/trade">Open wholesale trade desk <span aria-hidden="true">→</span></Link>
                </div>
              ) : null}
              {filteredListings.length ? (
                <div className="marketplace-product-grid">
                  {filteredListings.map((listing) => {
                    const seller = sellerById.get(listing.organization_id)!;
                    const store = storeById.get(listing.organization_id);
                    const imageUrl = listing.product_image_url ?? "";
                    const quantity = Number(listing.available_quantity);
                    const available = Number.isFinite(quantity) && quantity > 0;
                    return (
                      <article className="marketplace-product-card" key={listing.id}>
                        <div className="marketplace-product-image">
                          {imageUrl ? <img src={imageUrl} alt={listing.product_name} loading="lazy" /> : <span>◇</span>}
                          <span className="marketplace-verified-chip">Verified seller</span>
                        </div>
                        <div className="marketplace-product-content">
                          <p className="marketplace-product-category">{listing.product_category || "Product"}</p>
                          <h3>{listing.product_name}</h3>
                          <p className="marketplace-price">{formatMoney(listing.asking_price, listing.currency)} <small>/ {listing.product_unit}</small></p>
                          <p className="marketplace-seller-name">{seller.public_name}</p>
                          <div className="marketplace-product-meta">
                            <span>{seller.city || seller.district || seller.country_code}</span>
                            <span>{available ? `${quantity.toLocaleString("en-UG")} available` : "Confirm stock"}</span>
                            <span>MOQ {Number(listing.minimum_order_quantity).toLocaleString("en-UG")}</span>
                          </div>
                          <p className="marketplace-freshness">{freshLabel(listing.updated_at)}</p>
                          {store ? <Link className="marketplace-card-link" href={`/store/${store.store_slug}`}>View seller store <span aria-hidden="true">→</span></Link> : <span className="marketplace-card-link marketplace-card-disabled">Supplier profile</span>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="marketplace-empty compact">
                  <h3>No matching supply listings yet</h3>
                  <p>Try another search or location. XiAV will not invent products or availability.</p>
                </div>
              )}
            </section>
          ) : null}
        </>
      )}

      <section className="marketplace-seller-cta">
        <div>
          <p className="marketplace-eyebrow">FOR RETAILERS, WHOLESALERS AND SUPPLIERS</p>
          <h2>Bring your business into the marketplace.</h2>
          <p>Connect your XiAV catalogue, submit business verification and manage orders from your business workspace.</p>
        </div>
        <Link href="/signup">Create your business workspace <span aria-hidden="true">→</span></Link>
      </section>
      <footer className="marketplace-footer">
        <span>XiAV — Intelligence, Innovation, Impact.</span>
        <Link href="/">About XiAV</Link>
        <Link href="/feedback">Share feedback</Link>
      </footer>
    </main>
  );
}
