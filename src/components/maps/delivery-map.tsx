"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { LatLng } from "@/lib/maps/geo";
import type { MapPin } from "@/components/maps/delivery-map-inner";

const DeliveryMapInner = dynamic(() => import("@/components/maps/delivery-map-inner"), {
  ssr: false,
  loading: () => <p className="muted">Map will load when you open it.</p>,
});

export function DeliveryMap({
  pins,
  onPick,
  startOpen = false,
}: {
  pins: MapPin[];
  onPick?: (point: LatLng) => void;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  if (!open) {
    return (
      <button className="button button-secondary" type="button" onClick={() => setOpen(true)}>
        Show map
      </button>
    );
  }
  return (
    <div className="delivery-map-wrap">
      <DeliveryMapInner pins={pins} onPick={onPick} />
      {onPick && <p className="muted">Tap the map to drop a pin.</p>}
    </div>
  );
}

export function DirectionsButton({ href, label }: { href: string | null; label: string }) {
  if (!href) return null;
  return (
    <a className="button button-primary directions-button" href={href} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
