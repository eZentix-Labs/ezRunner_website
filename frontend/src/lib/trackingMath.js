// Pure helpers for the live tracking UI (unit-tested). No coordinates are ever produced here — only transformed from real fixes.
/** Google's encoded polyline -> [{lat,lng}] (standard algorithm, precision 1e5). */
export function decodePolyline(str) {
  const out = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0, result = 0, b;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && i <= str.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += d; else lng += d;
    }
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}
export const validLatLng = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
export const toLatLng = (p) => (p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) ? { lat: Number(p.latitude), lng: Number(p.longitude) } : null);
export const haversineMeters = (a, b) => { const R = 6371000, r = (d) => (d * Math.PI) / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
/** Linear interpolation between two REAL fixes, for drawing the marker smoothly. t is clamped to [0,1]. */
export const lerpPoint = (a, b, t) => { const k = Math.min(1, Math.max(0, t)); return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k }; };
/** How long to glide between two fixes: the real time that separated them, kept within a comfortable range. */
export const glideMs = (prevAt, nextAt) => { const d = Date.parse(nextAt) - Date.parse(prevAt); return Number.isFinite(d) ? Math.min(8000, Math.max(1000, d)) : 1500; };
/** Age of a fix, corrected for clock skew between this device and the server (serverNow is the server's clock when it sent it). */
export const ageSeconds = (at, { serverNow, receivedAt }, nowMs = Date.now()) => { const skew = Number.isFinite(serverNow) ? serverNow - receivedAt : 0; return Math.max(0, Math.round((nowMs + skew - Date.parse(at)) / 1000)); };
export const isStale = (age, staleSeconds = 90) => age > staleSeconds;
export const agoText = (s) => (s < 10 ? "just now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`);
export const etaText = (durationSec, nowMs = Date.now()) => { if (!Number.isFinite(durationSec)) return null; const mins = Math.max(1, Math.round(durationSec / 60)); return { mins, arrival: new Date(nowMs + durationSec * 1000) }; };
/** Whether the route should be re-requested (paid API): first time, rider moved >100 m, or 45 s passed. */
export const shouldRefreshRoute = (last, cur, nowMs = Date.now()) => !last || haversineMeters(last.point, cur) > 100 || nowMs - last.at > 45_000;
export const boundsOf = (pts) => { const p = pts.filter(validLatLng); if (!p.length) return null; return { south: Math.min(...p.map((x) => x.lat)), north: Math.max(...p.map((x) => x.lat)), west: Math.min(...p.map((x) => x.lng)), east: Math.max(...p.map((x) => x.lng)) }; };
export const insideBounds = (b, p) => b && p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
