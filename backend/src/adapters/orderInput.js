// Server-side validation/whitelisting of what the browser sends for a quote or an order (DELIVERY ONLY).
// Prices, status, source, payment status are never accepted from the client; anything not listed is dropped.
import { HttpError } from "../errors.js";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const txt = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const bad = (m, c) => new HttpError(400, m, c);

/** Customer address → validated snapshot (or null when absent and not required). */
export function sanitizeAddress(a, { required, needPin }) {
  if (!a || typeof a !== "object") { if (required) throw bad("Choose a delivery address", "ADDRESS_REQUIRED"); return null; }
  const out = {
    name: txt(a.name, 60), phone: String(a.phone ?? "").replace(/[^\d+]/g, ""), house: txt(a.house, 80), street: txt(a.street, 120), area: txt(a.area, 80),
    landmark: txt(a.landmark, 120), city: txt(a.city, 60), state: txt(a.state, 60), pincode: String(a.pincode ?? "").trim(), instructions: txt(a.instructions, 200),
  };
  const lat = Number(a.lat), lng = Number(a.lng);
  const hasPin = a.lat != null && a.lat !== "" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (hasPin) { out.lat = lat; out.lng = lng; }
  if (out.pincode && !/^\d{6}$/.test(out.pincode)) throw bad("Enter a valid 6-digit PIN code", "BAD_PINCODE");
  if (required) {
    if (out.name.length < 2) throw bad("Enter the name of the person receiving the order", "BAD_NAME");
    if (!/^\+?\d{10,15}$/.test(out.phone)) throw bad("Enter a valid phone number for the delivery partner", "BAD_PHONE");
    if (out.house.length < 1) throw bad("Enter your house / flat number", "BAD_ADDRESS");
    if (out.area.length < 2 && out.street.length < 2) throw bad("Enter your street or area", "BAD_ADDRESS");
    if (out.city.length < 2) throw bad("Enter your city", "BAD_ADDRESS");
    if (out.state.length < 2) throw bad("Enter your state", "BAD_ADDRESS");
    if (!out.pincode) throw bad("Enter your PIN code", "BAD_PINCODE");
    if (needPin && !hasPin) throw bad("Pin your location on the address so the rider can find you", "LOCATION_PIN_REQUIRED");
  }
  return out;
}
export const composeAddress = (a) => `${[a.house, a.street, a.area, a.city, a.state].filter(Boolean).join(", ")} - ${a.pincode}`.slice(0, 300);

export function sanitizeOrderInput(body, restaurant, { forOrder }) {
  if (!body || typeof body !== "object") throw bad("Invalid request body", "BAD_BODY");
  const { items } = body;
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) throw bad("Add 1 to 100 items to your order", "BAD_ITEMS");
  const cleanItems = items.map((l) => {
    const qty = Number(l?.qty);
    if (!ID_RE.test(String(l?.menuItemId ?? "")) || !Number.isInteger(qty) || qty < 1 || qty > 99) throw bad("Invalid item in order", "BAD_ITEMS");
    const addonIds = Array.isArray(l.addonIds) ? l.addonIds.map(String) : [];
    if (addonIds.length > 30 || addonIds.some((a) => !ID_RE.test(a))) throw bad("Invalid add-on in order", "BAD_ITEMS");
    const line = { menuItemId: String(l.menuItemId), qty, ...(addonIds.length && { addonIds }) };
    if (forOrder && txt(l.notes, 300)) line.notes = txt(l.notes, 300);
    return line;
  });
  // This platform is home-delivery only. Any other order type from a client is rejected, never mapped.
  if (body.orderType !== undefined && body.orderType !== "DELIVERY") throw bad("ezRunner supports home delivery only", "ORDER_TYPE_UNSUPPORTED");
  const out = { items: cleanItems, address: sanitizeAddress(body.address, { required: forOrder, needPin: true }) };
  if (txt(body.couponCode, 40) && restaurant.capabilities.coupons) out.couponCode = txt(body.couponCode, 40);
  if (forOrder) {
    const allowed = ["Cash", ...(restaurant.capabilities.onlinePayment ? ["Online"] : [])];
    const method = body.paymentMethod;
    if (!allowed.includes(method)) throw bad("Choose an available payment method", "PAYMENT_METHOD_NOT_ALLOWED");
    out.paymentMethod = method;
    if (!/^[A-Za-z0-9._-]{8,80}$/.test(String(body.idempotencyKey ?? ""))) throw bad("Missing idempotency key", "BAD_IDEMPOTENCY_KEY");
    out.idempotencyKey = body.idempotencyKey;
  }
  return out;
}

/** What the Zen OS backend's POST /orders|/orders/quote expects for a delivery order. */
export function toZenosBody(clean, { forOrder }) {
  const body = { items: clean.items, orderType: "ONLINE", ...(clean.couponCode && { couponCode: clean.couponCode }) };
  if (clean.address) {
    const a = clean.address;
    body.delivery = { address: composeAddress(a), landmark: a.landmark, latitude: a.lat, longitude: a.lng, contactName: a.name, contactPhone: a.phone };
    if (forOrder) { body.customerName = a.name; body.customerPhone = a.phone; const notes = [a.instructions, clean.feeNote].filter(Boolean).join(" | "); if (notes) body.notes = notes.slice(0, 300); }
  }
  if (forOrder) { body.paymentMethod = clean.paymentMethod; body.idempotencyKey = clean.idempotencyKey; }
  return body;
}
