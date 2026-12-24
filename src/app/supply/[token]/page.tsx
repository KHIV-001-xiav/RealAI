import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicSupplyView } from "@/lib/tokens/public-access";
import { SupplyActions } from "@/components/public-loop-forms";
import { I18nProvider } from "@/components/i18n-provider";
import { LanguageGlobe } from "@/components/language-picker";
import { getPublicPageMessages } from "@/lib/i18n/server";
import { ShopMark } from "@/components/person-avatar";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function SupplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPublicToken(token) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_supply", { p_token: token });
  const supply = toPublicSupplyView(data);
  if (!supply) notFound();
  const { locale, messages } = await getPublicPageMessages(supply.shop_locale);

  return (
    <I18nProvider locale={locale}>
      <main className="public-loop-page">
        <div className="public-language"><LanguageGlobe publicPage /></div>
        <p className="eyebrow">{messages.public.supplyOrder}</p>
        <div className="public-shop-brand">
          <ShopMark name={supply.business_name} logoUrl={supply.shop_logo_url} />
          <h1>{supply.business_name}</h1>
        </div>
        <p>{messages.public.hello.replace("{name}", supply.supplier_name)}</p>
        <p>{messages.public.order.replace("{number}", supply.po_number)}</p>
        <p>{supply.product_name} × {supply.quantity} {supply.unit}</p>
        {supply.unit_price != null && <p>{messages.public.usualPrice.replace("{price}", supply.currency + " " + Number(supply.unit_price).toLocaleString("en-UG"))}</p>}
        <SupplyActions token={token} status={supply.status} />
      </main>
    </I18nProvider>
  );
}
