import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicDeliveryView } from "@/lib/tokens/public-access";
import { DeliveryActions } from "@/components/public-loop-forms";
import { DeliveryMap, DirectionsButton } from "@/components/maps/delivery-map";
import { asLatLng, googleMapsDirectionsUrl } from "@/lib/maps/geo";
import { I18nProvider } from "@/components/i18n-provider";
import { LanguageGlobe } from "@/components/language-picker";
import { getPublicPageMessages } from "@/lib/i18n/server";
import { ShopMark } from "@/components/person-avatar";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

function statusLabel(status: string, messages: Awaited<ReturnType<typeof getPublicPageMessages>>["messages"]) {
  if (status === "waiting_for_rider") return messages.public.waitingRider;
  if (status === "picked_up") return messages.public.picked_up;
  if (status === "delivered") return messages.public.delivered;
  if (status === "cancelled") return messages.public.cancelled;
  return status.replaceAll("_", " ");
}

export default async function DeliveryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPublicToken(token) || !isSupabaseConfigured()) notFound();
  const { url, publishableKey } = getSupabasePublicConfig();
  const supabase = createSupabaseClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc("get_public_delivery", { p_token: token });
  const job = toPublicDeliveryView(data);
  if (!job) notFound();

  const pickup = asLatLng(job.pickup_latitude, job.pickup_longitude);
  const dropoff = asLatLng(job.dropoff_latitude, job.dropoff_longitude);
  const rider = asLatLng(job.rider_latitude, job.rider_longitude);
  const pickupOrigin = rider ?? pickup;
  const { locale, messages } = await getPublicPageMessages(job.shop_locale);

  return (
    <I18nProvider locale={locale}>
      <main className="public-loop-page">
        <div className="public-language"><LanguageGlobe publicPage /></div>
        <p className="eyebrow">{messages.public.deliveryJob}</p>
        <div className="public-shop-brand">
          <ShopMark name={job.business_name} logoUrl={job.shop_logo_url} />
          <h1>{job.business_name}</h1>
        </div>
        <p>{messages.public.order.replace("{number}", job.order_number)}</p>
        <p>{messages.public.status.replace("{status}", statusLabel(job.status, messages))}</p>
        <p>{messages.public.pickup.replace("{place}", job.pickup_landmark || messages.public.shop)}</p>
        <p>{messages.public.dropoff.replace("{place}", job.dropoff_landmark || messages.public.askShop)}</p>
        <p>{messages.public.items.replace("{count}", String(job.item_count))}</p>
        <DeliveryMap
          startOpen
          pins={[
            pickup ? { id: "pickup", label: messages.ordersLoop.pickup, point: pickup, color: "#4b8cff" } : null,
            dropoff ? { id: "dropoff", label: messages.ordersLoop.dropoff, point: dropoff, color: "#4be0df" } : null,
            rider ? { id: "rider", label: messages.public.yourBase, point: rider, color: "#f3c36b" } : null,
          ].filter((pin): pin is NonNullable<typeof pin> => pin !== null)}
        />
        {pickupOrigin && pickup && (
          <DirectionsButton href={googleMapsDirectionsUrl(pickupOrigin, pickup)} label={messages.public.toPickup} />
        )}
        {pickup && dropoff && (
          <DirectionsButton href={googleMapsDirectionsUrl(pickup, dropoff)} label={messages.public.toDropoff} />
        )}
        <DeliveryActions token={token} status={job.status} />
      </main>
    </I18nProvider>
  );
}
