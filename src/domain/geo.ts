import { DomainError } from "./errors";

/**
 * Reference point per city: the centroid of that city's restaurants in the
 * dataset. Users who only give a city (eval users) are placed here.
 */
export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  bombay: "Mumbai",
  mumbai: "Mumbai",
  delhi: "Delhi",
  "new delhi": "Delhi",
  "delhi ncr": "Delhi",
  hyderabad: "Hyderabad",
  chennai: "Chennai",
  madras: "Chennai",
  pune: "Pune",
};

export function normalizeCity(input: string): string {
  const city = CITY_ALIASES[input.trim().toLowerCase()];
  if (!city) {
    throw new DomainError(
      "UNSUPPORTED_CITY",
      `Twiggy does not deliver in "${input}" yet. Supported cities: ${Object.keys(CITY_CENTERS).join(", ")}.`,
    );
  }
  return city;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Travel model, documented in ARCHITECTURE.md:
//   road distance = straight-line distance x 1.3 (Indian city road factor)
//   rider speed   = 25 km/h average in city traffic
//   + 5 minutes fixed for pickup and handover
export const ROAD_FACTOR = 1.3;
export const RIDER_SPEED_KMPH = 25;
export const HANDOVER_MINUTES = 5;

export function travelMinutes(distanceKm: number): number {
  return Math.ceil(HANDOVER_MINUTES + ((distanceKm * ROAD_FACTOR) / RIDER_SPEED_KMPH) * 60);
}

/** ETA = prep time of the slowest item (kitchens cook in parallel) + travel. */
export function etaMinutes(prepMinutes: number, travel: number): number {
  return prepMinutes + travel;
}
