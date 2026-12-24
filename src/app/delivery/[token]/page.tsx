import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabasePublicConfig } from "@/lib/supabase/env";
import { isPublicToken, toPublicDeliveryView } from "@/lib/tokens/public-access";
import { DeliveryActions } from "@/components/public-loop-forms";
import { DeliveryMap, DirectionsButton } from "@/components/maps/delivery-map";
import { asLatLng, googleMapsDirectionsUrl } from "@/lib/maps/geo";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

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

  return (
    <main className="public-loop-page">
      <p className="eyebrow">DELIVERY JOB</p>
      <h1>{job.business_name}</h1>
      <p>Order {job.order_number}</p>
      <p>Status: {job.status.replaceAll("_", " ")}</p>
      <p>Pickup: {job.pickup_landmark || "Shop"}</p>
      <p>Drop-off: {job.dropoff_landmark || "Ask the shop"}</p>
      <p>Items: {job.item_count}</p>
      <DeliveryMap
        startOpen
        pins={[
          pickup ? { id: "pickup", label: "Pickup", point: pickup, color: "#4b8cff" } : null,
          dropoff ? { id: "dropoff", label: "Drop-off", point: dropoff, color: "#4be0df" } : null,
          rider ? { id: "rider", label: "Your base", point: rider, color: "#f3c36b" } : null,
        ].filter((pin): pin is NonNullable<typeof pin> => pin !== null)}
      />
      {pickupOrigin && pickup && (
        <DirectionsButton href={googleMapsDirectionsUrl(pickupOrigin, pickup)} label="Get directions to pickup" />
      )}
      {pickup && dropoff && (
        <DirectionsButton href={googleMapsDirectionsUrl(pickup, dropoff)} label="Get directions to drop-off" />
      )}
      <DeliveryActions token={token} status={job.status} />
    </main>
  );
}
