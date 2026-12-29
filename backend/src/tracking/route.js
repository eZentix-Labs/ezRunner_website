// Google Routes API (server key; never sent to the browser). Returns real route data or { available:false, reason } — nothing is invented.
import { validCoords } from "./view.js";

const URL_ = "https://routes.googleapis.com/directions/v2:computeRoutes";
const CACHE_MS = 25_000;
const round = (n) => Math.round(n * 1000) / 1000; // ~110 m: nearby fixes share one (paid) call

export function createRouteService({ key, fetchImpl = fetch, now = Date.now, timeoutMs = 8000 }) {
  const cache = new Map();
  return async function computeRoute(cacheKey, from, to) {
    if (!key) return { available: false, reason: "ROUTES_NOT_CONFIGURED" };
    if (!from || !to || !validCoords(from.latitude, from.longitude) || !validCoords(to.latitude, to.longitude)) return { available: false, reason: "NO_COORDINATES" };
    const ck = `${cacheKey}:${round(from.latitude)}:${round(from.longitude)}:${round(to.latitude)}:${round(to.longitude)}`;
    const hit = cache.get(ck);
    if (hit && now() - hit.at < CACHE_MS) return hit.value;
    let value;
    try {
      const res = await fetchImpl(URL_, {
        method: "POST", signal: AbortSignal.timeout(timeoutMs),
        headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline" },
        body: JSON.stringify({ origin: { location: { latLng: { latitude: from.latitude, longitude: from.longitude } } }, destination: { location: { latLng: { latitude: to.latitude, longitude: to.longitude } } }, travelMode: "TWO_WHEELER", routingPreference: "TRAFFIC_AWARE" }),
      });
      if (!res.ok) value = { available: false, reason: "ROUTES_API_ERROR" };
      else {
        const r = (await res.json())?.routes?.[0];
        const secs = r?.duration ? Number(String(r.duration).replace("s", "")) : NaN;
        value = r?.polyline?.encodedPolyline ? { available: true, polyline: r.polyline.encodedPolyline, durationSec: Number.isFinite(secs) ? secs : null, distanceMeters: r.distanceMeters ?? null } : { available: false, reason: "NO_ROUTE" };
      }
    } catch { value = { available: false, reason: "ROUTES_API_ERROR" }; }
    if (value.available) cache.set(ck, { at: now(), value }); // only successes are cached
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return value;
  };
}
