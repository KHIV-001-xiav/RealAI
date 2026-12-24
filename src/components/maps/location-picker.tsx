"use client";

import { useState } from "react";
import { DeliveryMap } from "@/components/maps/delivery-map";
import { asLatLng, type LatLng } from "@/lib/maps/geo";
import { useI18n } from "@/components/i18n-provider";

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
  const { t } = useI18n();
  const [notice, setNotice] = useState("");
  const point = asLatLng(value.latitude, value.longitude);

  function useCurrent() {
    if (!navigator.geolocation) {
      setNotice(t("maps.noGeo"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          ...value,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setNotice(t("maps.pinSaved"));
      },
      () => setNotice(t("maps.geoFailed")),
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
          placeholder={t("maps.landmarkPlaceholder")}
        />
      </label>
      <div className="loop-actions">
        <button className="button button-secondary" type="button" onClick={useCurrent}>{t("maps.useCurrent")}</button>
      </div>
      <DeliveryMap
        pins={point ? [{ id: "picked", label: value.landmark || label, point, color: "#4be0df" }] : []}
        onPick={pick}
      />
      {point && <p className="muted">{t("maps.mapPinSaved")}</p>}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}
