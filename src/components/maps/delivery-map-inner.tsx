"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LatLng } from "@/lib/maps/geo";
import { KAMPALA_CENTER } from "@/lib/maps/geo";
import "leaflet/dist/leaflet.css";

export type MapPin = {
  id: string;
  label: string;
  point: LatLng;
  color: string;
};

function FitPins({ pins }: { pins: MapPin[] }) {
  const map = useMap();
  useEffect(() => {
    if (pins.length === 0) return;
    if (pins.length === 1) {
      map.setView([pins[0].point.latitude, pins[0].point.longitude], 14);
      return;
    }
    map.fitBounds(pins.map((pin) => [pin.point.latitude, pin.point.longitude]), { padding: [28, 28] });
  }, [map, pins]);
  return null;
}

function ClickPicker({ onPick }: { onPick?: (point: LatLng) => void }) {
  useMapEvents({
    click(event) {
      onPick?.({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    },
  });
  return null;
}

export default function DeliveryMapInner({
  pins,
  onPick,
}: {
  pins: MapPin[];
  onPick?: (point: LatLng) => void;
}) {
  const center = pins[0]?.point ?? KAMPALA_CENTER;
  return (
    <MapContainer
      center={[center.latitude, center.longitude]}
      zoom={13}
      scrollWheelZoom={false}
      className="delivery-map"
      style={{ height: 280, width: "100%", borderRadius: 12 }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitPins pins={pins} />
      {onPick && <ClickPicker onPick={onPick} />}
      {pins.map((pin) => (
        <CircleMarker
          key={pin.id}
          center={[pin.point.latitude, pin.point.longitude]}
          radius={10}
          pathOptions={{ color: pin.color, fillColor: pin.color, fillOpacity: 0.85 }}
        >
          <Popup>{pin.label}</Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
