import { asLatLng, formatAboutKm, haversineKm, type LatLng } from "../maps/geo";

export type RiderChoice = {
  id: string;
  name: string;
  phone: string;
  areaLandmark: string | null;
  latitude: number | null;
  longitude: number | null;
  isActive: boolean;
};

function normalizeArea(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function areaMatches(riderArea: string, dropoff: string): boolean {
  if (!riderArea || !dropoff) return false;
  return riderArea.includes(dropoff) || dropoff.includes(riderArea);
}

/**
 * Prefer the nearest rider by straight-line distance when coordinates exist.
 * Fall back to a saved area match. Never invent road distance or travel time.
 */
export function suggestRider(input: {
  riders: RiderChoice[];
  dropoffLandmark?: string | null;
  dropoffLatitude?: number | null;
  dropoffLongitude?: number | null;
  pickupLatitude?: number | null;
  pickupLongitude?: number | null;
}): { rider: RiderChoice; reason: string; distanceKm: number | null } | null {
  const active = input.riders.filter((rider) => rider.isActive);
  if (active.length === 0) return null;

  const target = asLatLng(input.dropoffLatitude, input.dropoffLongitude)
    ?? asLatLng(input.pickupLatitude, input.pickupLongitude);

  if (target) {
    const withLocation = active
      .map((rider) => {
        const point = asLatLng(rider.latitude, rider.longitude);
        return point ? { rider, km: haversineKm(point, target) } : null;
      })
      .filter((row): row is { rider: RiderChoice; km: number } => row !== null)
      .sort((a, b) => a.km - b.km);

    if (withLocation.length > 0) {
      const nearest = withLocation[0];
      return {
        rider: nearest.rider,
        distanceKm: nearest.km,
        reason: nearest.rider.name + " is " + formatAboutKm(nearest.km) + " in a straight line. This is not a road distance.",
      };
    }
  }

  const dropoff = normalizeArea(input.dropoffLandmark);
  if (dropoff) {
    const areaMatch = active.find((rider) => areaMatches(normalizeArea(rider.areaLandmark), dropoff));
    if (areaMatch) {
      return {
        rider: areaMatch,
        distanceKm: null,
        reason: "Saved area matches " + (areaMatch.areaLandmark || dropoff) + ". No map pin was saved, so XiAV did not guess a distance.",
      };
    }
  }

  return {
    rider: active[0],
    distanceKm: null,
    reason: "No matching area or map pin was saved, so XiAV picked a rider from your list.",
  };
}

export function riderBase(rider: RiderChoice): LatLng | null {
  return asLatLng(rider.latitude, rider.longitude);
}
