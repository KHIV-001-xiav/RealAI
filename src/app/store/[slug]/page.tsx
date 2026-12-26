import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { StorefrontCatalogue } from "@/components/storefront-catalogue";
import { formatMoney, resolveCurrency } from "@/lib/money/currency";
import { getRequestMessages } from "@/lib/i18n/server";
import { LanguageGlobe } from "@/components/language-picker";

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
  return formatMoney(Number(value), currency);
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
  const { messages } = await getRequestMessages();
  const whatsappMessage = messages.store.hello.replace("{name}", store.store_name);
  const whatsappLink = store.whatsapp_phone
    ? "https://wa.me/" + store.whatsapp_phone + "?text=" + encodeURIComponent(whatsappMessage)
    : null;

  return (
    <main className="public-store-page">
      <nav className="public-store-nav">
        <Link href="/" aria-label={messages.common.xiavHome}>
          <Image src="/xiav-primary-logo.webp" alt="XiAV" width={132} height={47} unoptimized />
        </Link>
        <LanguageGlobe />
        <span className="public-store-powered">{messages.store.powered}</span>
      </nav>

      <section className="public-store-hero">
        <span className="public-store-badge"><i /> {messages.store.badge}</span>
        <p className="eyebrow">{messages.store.welcome}</p>
        <h1>{store.store_name}</h1>
        <p className="public-store-description">
          {store.description || messages.store.explore}
        </p>
        <div className="public-store-actions">
          {whatsappLink ? (
            <a className="button button-primary" href={whatsappLink} target="_blank" rel="noreferrer">
              {messages.store.whatsapp} <span aria-hidden="true">↗</span>
            </a>
          ) : (
            <span className="public-store-contact-note">{messages.store.noContact}</span>
          )}
          <span className="public-store-currency">{messages.store.pricesIn.replace("{currency}", resolveCurrency(store.currency))}</span>
        </div>
      </section>

      <section className="public-store-catalogue">
        <div className="public-store-section-heading">
          <div>
            <p className="eyebrow">{messages.store.catalogue}</p>
            <h2>{messages.store.products}</h2>
          </div>
          <span>{messages.store.listed.replace("{count}", String(products.length))}</span>
        </div>

        {productError ? (
          <div className="public-store-empty">
            <h3>{messages.store.unavailable}</h3>
            <p>{messages.store.unavailableHelp}</p>
          </div>
        ) : products.length === 0 ? (
          <div className="public-store-empty">
            <h3>{messages.store.preparing}</h3>
            <p>{messages.store.preparingHelp}</p>
          </div>
        ) : (
          <StorefrontCatalogue
            products={products}
            currency={resolveCurrency(store.currency)}
            storeName={store.store_name}
            storeSlug={store.store_slug}
          />
        )}
      </section>

      <footer className="public-store-footer">
        <span>{messages.store.footer}</span>
        <Link href="/">{messages.store.poweredBy}</Link>
      </footer>
    </main>
  );
}
