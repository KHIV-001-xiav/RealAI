export type LatLng = { latitude: number; longitude: number };

export function isLatLng(latitude: unknown, longitude: unknown): latitude is number {
  return typeof latitude === "number" && typeof longitude === "number"
    && Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90
    && longitude >= -180 && longitude <= 180;
}

export function asLatLng(latitude: unknown, longitude: unknown): LatLng | null {
  const lat = typeof latitude === "number" ? latitude : Number(latitude);
  const lng = typeof longitude === "number" ? longitude : Number(longitude);
  if (!isLatLng(lat, lng)) return null;
  return { latitude: lat, longitude: lng };
}

/** Straight-line distance in kilometres. This is not a road distance. */
export function haversineKm(from: LatLng, to: LatLng): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(to.latitude - from.latitude);
  const dLng = toRad(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatAboutKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "";
  if (km < 0.1) return "about 0.1 km away";
  const rounded = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  return "about " + rounded + " km away";
}

export function googleMapsDirectionsUrl(origin: LatLng, destination: LatLng): string {
  return "https://www.google.com/maps/dir/?api=1"
    + "&origin=" + encodeURIComponent(origin.latitude + "," + origin.longitude)
    + "&destination=" + encodeURIComponent(destination.latitude + "," + destination.longitude)
    + "&travelmode=driving";
}

export function googleMapsSearchUrl(point: LatLng, label?: string): string {
  const query = label?.trim()
    ? label.trim() + " @" + point.latitude + "," + point.longitude
    : point.latitude + "," + point.longitude;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

export const KAMPALA_CENTER: LatLng = { latitude: 0.3476, longitude: 32.5825 };
