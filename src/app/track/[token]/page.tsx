import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicTrackView } from "@/lib/tokens/public-access";
import { TrackActions } from "@/components/public-loop-forms";
import { orderTimeline } from "@/lib/timeline/steps";
import { DeliveryMap, DirectionsButton } from "@/components/maps/delivery-map";
import { asLatLng, googleMapsSearchUrl } from "@/lib/maps/geo";
import { I18nProvider } from "@/components/i18n-provider";
import { LanguageGlobe } from "@/components/language-picker";
import { getPublicPageMessages } from "@/lib/i18n/server";
import { ShopMark } from "@/components/person-avatar";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPublicToken(token) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_track", { p_token: token });
  const track = toPublicTrackView(data);
  if (!track) notFound();
  const { locale, messages } = await getPublicPageMessages(track.shop_locale);
  const steps = orderTimeline({
    status: track.status,
    receiptSent: track.receipt_sent,
    deliveryStatus: track.delivery_status,
    buyerConfirmed: track.buyer_confirmed,
    labels: {
      ordered: messages.ordersLoop.ordered,
      receipt: messages.ordersLoop.receiptSent,
      rider: messages.ordersLoop.riderOnWay,
      delivered: messages.ordersLoop.delivered,
      buyer: messages.ordersLoop.buyerConfirmed,
    },
  });
  const shop = asLatLng(track.shop_latitude, track.shop_longitude);

  return (
    <I18nProvider locale={locale}>
      <main className="public-loop-page">
        <div className="public-language"><LanguageGlobe publicPage /></div>
        <p className="eyebrow">{messages.public.yourOrder}</p>
        <div className="public-shop-brand">
          <ShopMark name={track.business_name} logoUrl={track.shop_logo_url} />
          <h1>{track.business_name}</h1>
        </div>
        <p>{messages.public.order.replace("{number}", track.order_number)}</p>
        <ol className="loop-timeline">
          {steps.map((step) => (
            <li key={step.id} className={step.done ? "done" : ""}>{step.label}</li>
          ))}
        </ol>
        <ul>
          {track.items.map((item, index) => (
            <li key={index}>{item.name} × {item.quantity}</li>
          ))}
        </ul>
        {!track.needs_delivery && shop && (
          <>
            <p>{track.shop_landmark ? messages.public.pickupAtPlace.replace("{place}", track.shop_landmark) : messages.public.pickupAt + "."}</p>
            <DeliveryMap startOpen pins={[{ id: "shop", label: messages.public.shop, point: shop, color: "#4b8cff" }]} />
            <DirectionsButton href={googleMapsSearchUrl(shop, track.business_name)} label={messages.public.directions} />
          </>
        )}
        {track.buyer_confirmed ? (
          <p>{messages.public.thanks}</p>
        ) : (
          <TrackActions token={token} canConfirm={["confirmed", "processing", "fulfilled"].includes(track.status)} disputed={track.disputed} />
        )}
        {track.disputed && <p>{messages.public.problemTold}</p>}
      </main>
    </I18nProvider>
  );
}
