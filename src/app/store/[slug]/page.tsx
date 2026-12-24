import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { StorefrontCatalogue } from "@/components/storefront-catalogue";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  // Each storefront is its own page, so it must not inherit the home canonical.
  const canonical = "/store/" + encodeURIComponent(slug);
  const metadata: Metadata = {
    alternates: { canonical },
    openGraph: { url: canonical },
  };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !isSupabaseConfigured()) {
    return metadata;
  }
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("storefront_settings")
      .select("store_name,description")
      .eq("store_slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (data?.store_name) {
      metadata.title = data.store_name;
      metadata.description =
        data.description || "Browse products from " + data.store_name + ", a XiAV business storefront.";
    }
  } catch {
    // Fall back to the site-wide title and description.
  }
  return metadata;
}

type StorefrontRow = {
  organization_id: string;
  store_slug: string;
  store_name: string;
  description: string;
  whatsapp_phone: string | null;
  currency: string;
  is_published: boolean;
};

type PublicProduct = {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  selling_price: number | string;
  image_path: string | null;
};

function formatPrice(value: number | string, currency: string): string {
  const amount = Number(value);
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: currency.trim(),
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return currency.trim() + " " + amount.toLocaleString("en-UG");
  }
}

export default async function PublicStorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !isSupabaseConfigured()) {
    notFound();
  }

  const supabase = await createClient();
  const { data: storefront, error: storefrontError } = await supabase
    .from("storefront_settings")
    .select("organization_id,store_slug,store_name,description,whatsapp_phone,currency,is_published")
    .eq("store_slug", slug)
    .eq("is_published", true)
    .maybeSingle();

  if (storefrontError || !storefront) notFound();
  const store = storefront as StorefrontRow;

  const productQuery = await supabase
    .from("products")
    .select("id,organization_id,name,category,unit,selling_price,image_path")
    .eq("organization_id", store.organization_id)
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(100);

  const fallbackQuery = productQuery.error
    ? await supabase
        .from("products")
        .select("id,organization_id,name,category,unit,selling_price")
        .eq("organization_id", store.organization_id)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .limit(100)
    : productQuery;

  const productError = fallbackQuery.error;
  const products = ((fallbackQuery.data ?? []) as Array<Record<string, unknown>>).map((product) => ({
    id: String(product.id ?? ""),
    name: String(product.name ?? ""),
    category: typeof product.category === "string" ? product.category : null,
    unit: String(product.unit ?? "unit"),
    selling_price: (product.selling_price as number | string | undefined) ?? 0,
    image_path: typeof product.image_path === "string" ? product.image_path : null,
  }));
  const whatsappMessage = "Hello, I found " + store.store_name + " on XiAV. Please help me with your products.";
  const whatsappLink = store.whatsapp_phone
    ? "https://wa.me/" + store.whatsapp_phone + "?text=" + encodeURIComponent(whatsappMessage)
    : null;

  return (
    <main className="public-store-page">
      <nav className="public-store-nav">
        <Link href="/" aria-label="XiAV home">
          <Image src="/xiav-primary-logo.webp" alt="XiAV" width={132} height={64} unoptimized />
        </Link>
        <span className="public-store-powered">A XiAV business storefront</span>
      </nav>

      <section className="public-store-hero">
        <span className="public-store-badge"><i /> OFFICIAL BUSINESS CATALOGUE</span>
        <p className="eyebrow">WELCOME TO</p>
        <h1>{store.store_name}</h1>
        <p className="public-store-description">
          {store.description || "Explore the products available from this business."}
        </p>
        <div className="public-store-actions">
          {whatsappLink ? (
            <a className="button button-primary" href={whatsappLink} target="_blank" rel="noreferrer">
              Contact on WhatsApp <span aria-hidden="true">↗</span>
            </a>
          ) : (
            <span className="public-store-contact-note">Contact details have not been added yet.</span>
          )}
          <span className="public-store-currency">Prices in {store.currency.trim()}</span>
        </div>
      </section>

      <section className="public-store-catalogue">
        <div className="public-store-section-heading">
          <div>
            <p className="eyebrow">THE CATALOGUE</p>
            <h2>Products</h2>
          </div>
          <span>{products.length} listed</span>
        </div>

        {productError ? (
          <div className="public-store-empty">
            <h3>Catalogue temporarily unavailable</h3>
            <p>Please contact the business directly and try again later.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="public-store-empty">
            <h3>Products are being prepared</h3>
            <p>This business has not added any active products to its public catalogue yet.</p>
          </div>
        ) : (
          <StorefrontCatalogue
            products={products}
            currency={store.currency}
            storeName={store.store_name}
            storeSlug={store.store_slug}
          />
        )}
      </section>

      <footer className="public-store-footer">
        <span>Product information is supplied by the business. Availability and final prices should be confirmed directly.</span>
        <Link href="/">Powered by XiAV</Link>
      </footer>
    </main>
  );
}
