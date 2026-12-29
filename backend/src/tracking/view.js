// What the customer's tracking channel is allowed to carry. Everything is validated here, on the server, and comes from the
// restaurant backend — customers can never submit or alter coordinates (the channel has no client->server location event).
export const ACTIVE = ["ASSIGNED", "AT_RESTAURANT", "PICKED_UP", "AT_CUSTOMER"]; // delivery job statuses with a rider carrying the order
export const TERMINAL = ["DELIVERED", "FAILED", "CANCELLED"];

const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
export const validCoords = (lat, lng) => { const a = num(lat), b = num(lng); return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0); };

/** A rider fix from the backend -> a clean point, or null (bad coordinates / unreadable or future timestamp). */
export function normalizeLocation(l, nowMs) {
  if (!l || !validCoords(l.latitude, l.longitude)) return null;
  const at = Date.parse(l.at);
  if (!Number.isFinite(at) || at > nowMs + 2 * 60 * 1000) return null;
  const heading = num(l.heading);
  return { latitude: Number(l.latitude), longitude: Number(l.longitude), heading: Number.isFinite(heading) ? heading : null, at: new Date(at).toISOString() };
}
export const ageOf = (loc, nowMs, staleSeconds) => { const ageSeconds = Math.max(0, Math.round((nowMs - Date.parse(loc.at)) / 1000)); return { ageSeconds, stale: ageSeconds > staleSeconds }; };

/** The delivery view a customer's browser receives. No OTP, no tracking token, no internal ids beyond the order's own. */
export function clientView(v, { nowMs, staleSeconds }) {
  if (!v || !v.jobId) return { pending: true, status: v?.status || "PENDING", label: v?.label || "Waiting for the restaurant to accept your order", rider: null, ended: false };
  const active = ACTIVE.includes(v.status);
  const loc = active && v.rider?.location ? normalizeLocation(v.rider.location, nowMs) : null;
  const point = (p) => (p && validCoords(p.latitude, p.longitude) ? { latitude: Number(p.latitude), longitude: Number(p.longitude) } : null);
  return {
    pending: false, jobId: String(v.jobId), orderId: String(v.orderId), orderNo: v.orderNo || "", status: v.status, label: v.label, orderStatus: v.orderStatus || null,
    restaurant: { name: v.restaurant?.name || "", phone: v.restaurant?.phone || "", ...point(v.restaurant) },
    destination: point(v.destination),
    rider: v.rider && active ? { name: v.rider.name || "", phone: v.rider.phone || "", location: loc ? { ...loc, ...ageOf(loc, nowMs, staleSeconds) } : null } : null,
    assignedAt: v.assignedAt || null, pickedUpAt: v.pickedUpAt || null, deliveredAt: v.deliveredAt || null,
    ended: TERMINAL.includes(v.status),
  };
}

/** Physically impossible movement between two real fixes (> ~250 km/h). The restaurant backend's own cross-request speed check does not
 * take effect (it spreads a Mongoose document), so ezRunner filters implausible jumps itself before anything reaches a customer's map. */
export const MAX_SPEED_MPS = 70;
export function implausible(prev, next, maxMps = MAX_SPEED_MPS) {
  if (!prev || !next) return false;
  const R = 6371000, r = (d) => (d * Math.PI) / 180, dLat = r(next.latitude - prev.latitude), dLng = r(next.longitude - prev.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(prev.latitude)) * Math.cos(r(next.latitude)) * Math.sin(dLng / 2) ** 2;
  const meters = 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
  const secs = Math.max(1, (Date.parse(next.at) - Date.parse(prev.at)) / 1000);
  return meters / secs > maxMps;
}
