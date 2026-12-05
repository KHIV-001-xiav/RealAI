import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { ExploreMarketplace, type ExploreBusiness, type ExploreProduct } from "@/components/explore-marketplace";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Explore African businesses",
  description: "Discover real products and published business storefronts on XiAV.",
};

type StorefrontRow = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string;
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

export default async function ExplorePage() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="public-store-page">
        <div className="public-store-empty">
          <h1>XiAV discovery is being connected</h1>
          <p>The public catalogue is temporarily unavailable. Please try again later.</p>
          <Link className="button button-primary" href="/">Back to XiAV</Link>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: storeRows, error: storesError } = await supabase
    .from("storefront_settings")
    .select("organization_id,store_slug,store_name,description,currency")
    .eq("is_published", true)
    .order("store_name", { ascending: true })
    .limit(100);

  const stores = (storeRows ?? []) as StorefrontRow[];
  const organizationIds = stores.map((store) => store.organization_id);
  let productRows: ProductRow[] = [];
  let productsError = false;

  if (organizationIds.length > 0) {
    const { data, error } = await supabase
      .from("products")
      .select("id,organization_id,name,category,unit,selling_price,image_path")
      .in("organization_id", organizationIds)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(300);

    productsError = Boolean(error);
    productRows = (data ?? []) as ProductRow[];
  }

  const businessById = new Map<string, StorefrontRow>(stores.map((store) => [store.organization_id, store]));
  const businesses: ExploreBusiness[] = stores.map((store) => ({
    organizationId: store.organization_id,
    storeSlug: store.store_slug,
    storeName: store.store_name,
    description: store.description || "",
    currency: store.currency,
    productCount: productRows.filter((product) => product.organization_id === store.organization_id).length,
  }));

  const products: ExploreProduct[] = productRows.flatMap((product) => {
    const store = businessById.get(product.organization_id);
    if (!store) return [];
    return [{
      id: product.id,
      name: product.name,
      category: product.category,
      unit: product.unit,
      sellingPrice: Number(product.selling_price),
      imagePath: product.image_path,
      storeName: store.store_name,
      storeSlug: store.store_slug,
      currency: store.currency,
    }];
  });

  return (
    <main className="public-store-page">
      <nav className="public-store-nav">
        <Link href="/" aria-label="XiAV home" className="explore-wordmark">XiAV</Link>
        <Link href="/login" className="explore-nav-link">Business sign in <span aria-hidden="true">↗</span></Link>
      </nav>

      <section className="public-store-hero explore-hero">
        <span className="public-store-badge"><i /> THE XIAV BUSINESS NETWORK</span>
        <p className="eyebrow">DISCOVER • COMPARE • CONNECT</p>
        <h1>Find what your business needs.</h1>
        <p className="public-store-description">
          Explore products from businesses that have chosen to publish their XiAV storefronts.
          Contact the seller to confirm availability, terms and delivery.
        </p>
        <div className="explore-hero-actions">
          <Link className="button button-primary" href="/signup">List your business <span aria-hidden="true">→</span></Link>
          <span className="explore-trust-note">Only published business catalogues appear here.</span>
        </div>
      </section>

      {storesError ? (
        <section className="public-store-empty">
          <h2>Discovery is temporarily unavailable</h2>
          <p>XiAV could not load the public business directory. Please refresh and try again.</p>
        </section>
      ) : (
        <ExploreMarketplace businesses={businesses} products={products} productsError={productsError} />
      )}

      <footer className="public-store-footer">
        <span>Product information and photographs are provided by each business.</span>
        <Link href="/">Powered by XiAV</Link>
      </footer>
    </main>
  );
}
