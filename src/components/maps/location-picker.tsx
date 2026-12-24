"use client";

import { useState } from "react";
import { DeliveryMap } from "@/components/maps/delivery-map";
import { asLatLng, type LatLng } from "@/lib/maps/geo";

export type PickedLocation = {
  landmark: string;
  latitude: number | null;
  longitude: number | null;
};

export function LocationPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PickedLocation;
  onChange: (next: PickedLocation) => void;
}) {
  const [notice, setNotice] = useState("");
  const point = asLatLng(value.latitude, value.longitude);

  function useCurrent() {
    if (!navigator.geolocation) {
      setNotice("This phone cannot share its location. Tap the map or type a landmark.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          ...value,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setNotice("Current location saved as a map pin.");
      },
      () => setNotice("XiAV could not read your location. Tap the map or type a landmark."),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  function pick(next: LatLng) {
    onChange({ ...value, latitude: next.latitude, longitude: next.longitude });
  }

  return (
    <div className="location-picker">
      <label className="field">
        <span>{label}</span>
        <input
          value={value.landmark}
          onChange={(event) => onChange({ ...value, landmark: event.target.value })}
          placeholder="e.g. Nakawa market gate"
        />
      </label>
      <div className="loop-actions">
        <button className="button button-secondary" type="button" onClick={useCurrent}>Use my current location</button>
      </div>
      <DeliveryMap
        pins={point ? [{ id: "picked", label: value.landmark || label, point, color: "#4be0df" }] : []}
        onPick={pick}
      />
      {point && <p className="muted">Map pin saved.</p>}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}
