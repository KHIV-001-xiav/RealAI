import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicTrackView } from "@/lib/tokens/public-access";
import { TrackActions } from "@/components/public-loop-forms";
import { orderTimeline } from "@/lib/timeline/steps";
import { DeliveryMap, DirectionsButton } from "@/components/maps/delivery-map";
import { asLatLng, googleMapsSearchUrl } from "@/lib/maps/geo";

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
  const steps = orderTimeline({
    status: track.status,
    receiptSent: track.receipt_sent,
    deliveryStatus: track.delivery_status,
    buyerConfirmed: track.buyer_confirmed,
  });
  const shop = asLatLng(track.shop_latitude, track.shop_longitude);

  return (
    <main className="public-loop-page">
      <p className="eyebrow">YOUR ORDER</p>
      <h1>{track.business_name}</h1>
      <p>Order {track.order_number}</p>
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
          <p>Pickup at the shop{track.shop_landmark ? ": " + track.shop_landmark : ""}.</p>
          <DeliveryMap startOpen pins={[{ id: "shop", label: "Shop", point: shop, color: "#4b8cff" }]} />
          <DirectionsButton href={googleMapsSearchUrl(shop, track.business_name)} label="Get directions" />
        </>
      )}
      {track.buyer_confirmed ? (
        <p>Thank you. This order is complete.</p>
      ) : (
        <TrackActions token={token} canConfirm={["confirmed", "processing", "fulfilled"].includes(track.status)} disputed={track.disputed} />
      )}
      {track.disputed && <p>The shop has your problem report.</p>}
    </main>
  );
}
