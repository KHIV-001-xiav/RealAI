import type { LatLng } from "@/lib/maps/geo";

export type OptionalRoute = {
  ok: boolean;
  distanceKm: number | null;
  durationMinutes: number | null;
  message: string;
};

/**
 * Optional road routing. Only runs when OSRM_BASE_URL is set.
 * Failures never block delivery; the map still shows straight-line pins.
 */
export async function fetchOptionalRoute(from: LatLng, to: LatLng): Promise<OptionalRoute> {
  const base = process.env.OSRM_BASE_URL?.trim().replace(/\/$/, "");
  if (!base) {
    return {
      ok: false,
      distanceKm: null,
      durationMinutes: null,
      message: "Road routing is not set up. Distances stay straight-line only.",
    };
  }

  try {
    const url = base + "/route/v1/driving/"
      + from.longitude + "," + from.latitude + ";"
      + to.longitude + "," + to.latitude
      + "?overview=false";
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) {
      return { ok: false, distanceKm: null, durationMinutes: null, message: "Road routing is unavailable right now." };
    }
    const body = await response.json() as { routes?: Array<{ distance?: number; duration?: number }> };
    const route = body.routes?.[0];
    if (!route || typeof route.distance !== "number") {
      return { ok: false, distanceKm: null, durationMinutes: null, message: "Road routing is unavailable right now." };
    }
    return {
      ok: true,
      distanceKm: Math.round((route.distance / 1000) * 10) / 10,
      durationMinutes: typeof route.duration === "number" ? Math.round(route.duration / 60) : null,
      message: "Road route from the configured routing service.",
    };
  } catch {
    return { ok: false, distanceKm: null, durationMinutes: null, message: "Road routing is unavailable right now." };
  }
}
