"use client";

import { useState } from "react";
import { prepareDeliveryJob, sendReceiptEmail } from "@/app/dashboard/loop-actions";
import { orderTimeline } from "@/lib/timeline/steps";
import { siteOrigin, whatsappClickToChat } from "@/lib/whatsapp";
import { LocationPicker, type PickedLocation } from "@/components/maps/location-picker";
import { DeliveryMap, DirectionsButton } from "@/components/maps/delivery-map";
import { asLatLng, googleMapsDirectionsUrl } from "@/lib/maps/geo";

export type OrderLoopInfo = {
  id: string;
  order_number: string;
  status: string;
  receipt_token: string | null;
  track_token: string | null;
  receipt_sent_at: string | null;
  buyer_confirmed_at: string | null;
  auto_completed_at: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  delivery_status: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
  rider_latitude?: number | null;
  rider_longitude?: number | null;
};

export function OrderLoopPanel({ order }: { order: OrderLoopInfo }) {
  const [dropoff, setDropoff] = useState<PickedLocation>({ landmark: "", latitude: null, longitude: null });
  const [notice, setNotice] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const steps = orderTimeline({
    status: order.status,
    receiptSent: Boolean(order.receipt_sent_at || order.receipt_token),
    deliveryStatus: order.delivery_status,
    buyerConfirmed: Boolean(order.buyer_confirmed_at || order.auto_completed_at),
  });
  const origin = typeof window === "undefined" ? siteOrigin() : window.location.origin;
  const receiptUrl = order.receipt_token ? origin + "/receipt/" + order.receipt_token : "";
  const trackUrl = order.track_token ? origin + "/track/" + order.track_token : "";
  const receiptWhatsApp = receiptUrl
    ? whatsappClickToChat(order.customer_phone, "Here is your receipt: " + receiptUrl + (trackUrl ? " Track your order: " + trackUrl : ""))
    : null;
  const pickup = asLatLng(order.pickup_latitude, order.pickup_longitude);
  const dropPoint = asLatLng(dropoff.latitude ?? order.dropoff_latitude, dropoff.longitude ?? order.dropoff_longitude);
  const rider = asLatLng(order.rider_latitude, order.rider_longitude);

  async function sendRider() {
    const result = await prepareDeliveryJob({
      orderId: order.id,
      dropoffLandmark: dropoff.landmark,
      dropoffLatitude: dropoff.latitude,
      dropoffLongitude: dropoff.longitude,
      customerPhone: order.customer_phone ?? "",
    });
    setNotice(result.message);
    setWhatsappUrl(result.whatsappUrl ?? null);
  }

  async function emailReceipt() {
    const result = await sendReceiptEmail(order.id);
    setNotice(result.message);
  }

  if (!["confirmed", "processing", "fulfilled"].includes(order.status)) return null;

  return (
    <div className="order-loop-panel">
      <ol className="loop-timeline">
        {steps.map((step) => (
          <li key={step.id} className={step.done ? "done" : ""}>{step.label}</li>
        ))}
      </ol>
      {receiptUrl && (
        <p>
          <a href={receiptUrl} target="_blank" rel="noreferrer">Open receipt</a>
          {trackUrl && <> · <a href={trackUrl} target="_blank" rel="noreferrer">Buyer tracking link</a></>}
        </p>
      )}
      <div className="loop-actions">
        {receiptWhatsApp && (
          <a className="button button-secondary" href={receiptWhatsApp} target="_blank" rel="noreferrer">Send receipt on WhatsApp</a>
        )}
        {order.customer_email && (
          <button className="button button-secondary" type="button" onClick={() => void emailReceipt()}>Email receipt</button>
        )}
      </div>
      {(pickup || dropPoint || rider) && (
        <DeliveryMap
          pins={[
            pickup ? { id: "pickup", label: "Pickup", point: pickup, color: "#4b8cff" } : null,
            dropPoint ? { id: "dropoff", label: "Drop-off", point: dropPoint, color: "#4be0df" } : null,
            rider ? { id: "rider", label: "Rider base", point: rider, color: "#f3c36b" } : null,
          ].filter((pin): pin is NonNullable<typeof pin> => pin !== null)}
        />
      )}
      {pickup && dropPoint && (
        <DirectionsButton href={googleMapsDirectionsUrl(pickup, dropPoint)} label="Get directions" />
      )}
      {order.status !== "fulfilled" && (
        <div className="loop-form">
          <LocationPicker label="Drop-off landmark" value={dropoff} onChange={setDropoff} />
          <button className="button button-primary" type="button" onClick={() => void sendRider()} disabled={!dropoff.landmark.trim() && dropoff.latitude == null}>
            Suggest rider and prepare job
          </button>
        </div>
      )}
      {whatsappUrl && (
        <a className="button button-secondary" href={whatsappUrl} target="_blank" rel="noreferrer">Tell rider on WhatsApp</a>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}
