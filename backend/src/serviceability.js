// Can this restaurant deliver to this address RIGHT NOW? Pure function over (registry entry, live profile, address).
// Never guesses: anything unknown is `null` with a reason, not `true`. The restaurant's backend still re-validates every order.
import { haversineKm } from "./geo.js";

export const openNow = (opening, closing, tz, now = new Date()) => {
  const m = (s) => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
  const o = m(opening), c = m(closing);
  if (o === null || c === null || o === c) return null;
  let cur;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    cur = Number(parts.find((p) => p.type === "hour").value) * 60 + Number(parts.find((p) => p.type === "minute").value);
  } catch { return null; }
  return o < c ? cur >= o && cur < c : cur >= o || cur < c; // overnight window
};

export function checkServiceability(restaurant, profile, address, now = new Date()) {
  const out = (deliverable, code, message, extra = {}) => ({ deliverable, code, message, ...extra });
  if (!profile) return out(false, "RESTAURANT_UNREACHABLE", "This restaurant can't be reached right now", { acceptingOrders: false });
  const range = Number(profile.deliveryRange);
  const rangeKm = Number.isFinite(range) && range > 0 ? Math.round(range / 100) / 10 : null;
  const tz = restaurant.delivery?.timezone || profile.timezone || "Asia/Kolkata";
  const open = openNow(profile.openingTime, profile.closingTime, tz, now);
  const base = { openNow: open, rangeKm, acceptingOrders: false };
  if (profile.services?.delivery !== true) return out(false, "DELIVERY_DISABLED", "This restaurant isn't offering home delivery right now", base);
  if (profile.deliveryPayment && profile.deliveryPayment.available === false) return out(false, "NO_PAYMENT_METHOD", profile.deliveryPayment.unavailableReason || "No payment method is available for delivery", base);
  const rLat = Number(profile.latitude), rLng = Number(profile.longitude);
  if (profile.latitude == null || profile.longitude == null || !Number.isFinite(rLat) || !Number.isFinite(rLng) || !(range > 0)) return out(false, "NOT_CONFIGURED", "Delivery isn't fully set up for this restaurant yet", base);
  const pins = restaurant.delivery?.pincodes || [];
  const accepting = (d) => d && open !== false;
  if (!address) return out(null, "ADDRESS_NEEDED", "Choose a delivery address to check delivery", base);
  if (pins.length && address.pincode && !pins.includes(String(address.pincode))) return out(false, "PINCODE_NOT_SERVED", `This restaurant doesn't deliver to PIN code ${address.pincode}`, base);
  if (pins.length && !address.pincode) return out(null, "PINCODE_NEEDED", "Add your PIN code to check delivery", base);
  if (!Number.isFinite(address.lat) || !Number.isFinite(address.lng)) return out(null, "LOCATION_PIN_NEEDED", "Pin your location on this address so we can check the delivery distance", base);
  const km = haversineKm({ lat: rLat, lng: rLng }, { lat: address.lat, lng: address.lng });
  const distanceKm = Math.round(km * 10) / 10;
  if (km * 1000 > range) return out(false, "OUTSIDE_RANGE", `Too far — this restaurant delivers within ${rangeKm} km (you're ${distanceKm} km away)`, { ...base, distanceKm });
  return out(true, open === false ? "CLOSED" : "OK", open === false ? "Closed right now" : "Delivers to this address", { ...base, distanceKm, acceptingOrders: accepting(true) });
}
