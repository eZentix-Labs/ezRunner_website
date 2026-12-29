// In-memory mock adapter: runs the whole delivery journey (zones, payment, status lifecycle) with no real backend.
// Mirrors the verified Zen OS behaviour (403 OUTSIDE_DELIVERY_RANGE, idempotent orders, guest tokens). NOT for production.
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { HttpError } from "../errors.js";
import { haversineKm } from "../geo.js";

const MENUS = {
  "demo-spice": [
    { n: "Chicken Biryani", c: "Biryani", p: 220, tag: "Non Veg", r: 4.6 }, { n: "Paneer Butter Masala", c: "Main Course", p: 190, tag: "Veg", r: 4.4, op: 240 },
    { n: "Butter Naan", c: "Breads", p: 40, tag: "Veg", r: 4.1 }, { n: "Veg Biryani", c: "Biryani", p: 160, tag: "Veg", r: 4.2, addons: [{ n: "Raita", p: 25 }] },
  ],
  "demo-cafe": [
    { n: "Cappuccino", c: "Coffee", p: 120, tag: "Veg", r: 4.5 }, { n: "Cold Coffee", c: "Coffee", p: 140, tag: "Veg", r: 4.3, addons: [{ n: "Ice cream scoop", p: 40 }] },
    { n: "Brownie", c: "Desserts", p: 110, tag: "Veg", r: 4.7, op: 150 },
  ],
};
// Fixture restaurant locations/rules (mock only).
const RULES = {
  "demo-spice": { latitude: 22.5726, longitude: 88.3639, deliveryRange: 5000, avgDeliveryTime: 35, minOrderAmount: 150, methods: ["Cash"] },
  "demo-cafe": { latitude: 22.5958, longitude: 88.2636, deliveryRange: 3000, avgDeliveryTime: 20, minOrderAmount: 0, methods: ["Cash"] },
};
const DEFAULT_RULE = { latitude: 22.5726, longitude: 88.3639, deliveryRange: 5000, avgDeliveryTime: 30, minOrderAmount: 0, methods: ["Cash"] };
const FLOW = ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY", "PICKED_UP", "DELIVERED"]; // PICKED_UP = delivery leg (order stays READY)

export function createMockAdapter(restaurant, { stepSeconds = Number(process.env.MOCK_STEP_SECONDS ?? 15), now = Date.now } = {}) {
  const slug = restaurant.slug;
  const rule = { ...(RULES[slug] || DEFAULT_RULE), ...(restaurant.mockRules || {}) };
  const online = Boolean(restaurant.capabilities?.onlinePayment);
  const methods = online ? [...rule.methods, "Online"] : rule.methods;
  const items = (MENUS[slug] || MENUS["demo-spice"]).map((m, i) => ({
    _id: `${slug}-${i + 1}`.replace(/[^A-Za-z0-9_-]/g, ""), name: m.n, category: m.c, price: m.p, originalPrice: m.op, rating: m.r, tag: m.tag, isAvailable: true, image: "", description: `${m.n} (mock item)`,
    addons: (m.addons || []).map((a, j) => ({ _id: `${slug}-a${i + 1}-${j + 1}`, name: a.n, price: a.p, isAvailable: true })),
  }));
  const orders = new Map(); // id -> { order, token, step, createdMs, payFailed }
  let open = true; // test hook: restaurant switched delivery off
  const bus = new EventEmitter(); // stands in for the restaurant backend's tracking socket room
  const priceOf = (lines) => lines.map((l) => {
    const it = items.find((x) => x._id === l.menuItemId);
    if (!it) throw new HttpError(400, "An item is no longer on the menu", "ITEM_NOT_FOUND");
    const add = (l.addonIds || []).reduce((s, id) => { const a = it.addons.find((x) => x._id === id); if (!a) throw new HttpError(400, "Add-on not available", "ADDON_NOT_FOUND"); return s + a.price; }, 0);
    return { menuItemId: it._id, name: it.name, qty: l.qty, price: it.price + add, notes: l.notes };
  });
  const totals = (lines) => { const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0); const tax = Math.round(subtotal * 0.05); return { subtotal, discount: 0, tax, serviceCharge: 0, total: subtotal + tax, gstRate: 5, coupon: null, couponError: null }; };

  const stepOf = (e) => {
    if (e.order.paymentMethod === "Online" && e.order.paymentStatus !== "PAID") return -1;
    if (e.cancelled) return -2;
    const auto = stepSeconds > 0 ? Math.floor((now() - e.createdMs) / (stepSeconds * 1000)) : 0;
    return Math.min(FLOW.length - 1, Math.max(e.step, auto));
  };
  const view = (e) => {
    const s = stepOf(e), o = e.order;
    const status = s === -2 ? "CANCELLED" : s === -1 ? "AWAITING_PAYMENT" : s >= 5 ? "DELIVERED" : s === 4 ? "READY" : FLOW[s];
    const paid = o.paymentStatus === "PAID" || (s === 5 && o.paymentMethod === "Cash");
    const { guestAccessToken, idempotencyKey, ...rest } = o;
    return { ...rest, status, paymentStatus: paid ? "PAID" : o.paymentStatus };
  };
  const deliveryView = (e) => {
    const s = stepOf(e), v = view(e);
    const status = s < 3 ? "SEARCHING" : s === 3 ? "ASSIGNED" : s === 4 ? "PICKED_UP" : "DELIVERED";
    // No rider name / GPS is fabricated: mock exposes only status here.
    const jobStatus = e.cancelled ? "CANCELLED" : status;
    const live = ["ASSIGNED", "PICKED_UP", "AT_CUSTOMER"].includes(jobStatus);
    // Like the real backend: the rider's position is exposed only while the job is active and a rider is assigned.
    return { jobId: "job-" + e.order._id, orderId: e.order._id, orderNo: e.order.orderId, status: e.cancelled ? "CANCELLED" : s < 3 ? "SEARCHING" : jobStatus, label: jobStatus, orderStatus: v.status, trackingToken: `trk-${e.order._id}-${"a".repeat(8)}`,
      restaurant: { name: restaurant.name, latitude: rule.latitude, longitude: rule.longitude, phone: "" }, destination: { latitude: e.order.deliveryAddress.latitude, longitude: e.order.deliveryAddress.longitude },
      rider: e.rider ? { name: e.rider.name, phone: e.rider.phone, location: live ? e.riderLoc || null : null } : null };
  };
  const find = (id, req) => {
    const e = orders.get(id);
    if (!e || req?.headers?.["x-guest-order-token"] !== e.token) throw new HttpError(404, "Order not found", "NOT_FOUND");
    return e;
  };

  return {
    kind: "mock",
    // ── test hooks (not part of the adapter contract) ──
    _setOpen: (v) => { open = v; },
    _advance: (id) => { const e = orders.get(id); if (e && e.step < FLOW.length - 1) e.step += 1; },
    _cancel: (id) => { const e = orders.get(id); if (e) e.cancelled = true; },
    _settlePayment: (id, outcome) => { const e = orders.get(id); if (!e) return; if (outcome === "SUCCESS") { e.order.paymentStatus = "PAID"; e.createdMs = now(); } else e.payFailed = true; },
    _orders: orders,
    _assignRider: (id, rider) => { const e = orders.get(id); if (e) { e.rider = rider; bus.emit("status", id); } },
    _setRiderLocation: (id, loc) => { const e = orders.get(id); if (e) e.riderLoc = loc; },
    _emitLocation: (id, loc) => { const e = orders.get(id); if (e) { e.riderLoc = loc; } bus.emit("location", id, { jobId: "job-" + id, location: loc }); },
    _emitRaw: (id, payload) => bus.emit("location", id, payload),
    _emitStatus: (id) => bus.emit("status", id),
    _setUpstream: (live) => bus.emit("state", live),
    _listeners: () => bus.listenerCount("location"),

    async getProfile() {
      return {
        restaurantName: restaurant.name, address: restaurant.address || "", city: restaurant.city || "", services: { dineIn: false, takeAway: false, delivery: open },
        latitude: rule.latitude, longitude: rule.longitude, deliveryRange: rule.deliveryRange, avgDeliveryTime: rule.avgDeliveryTime, minOrderAmount: rule.minOrderAmount,
        openingTime: "00:00", closingTime: "23:59", deliveryPayment: { methods, available: true, defaultMethod: methods[0] }, phonePeEnabled: online, banners: [], phone: "",
      };
    },
    async getMenu(q) {
      const s = String(q.search || "").toLowerCase();
      return items.filter((i) => (!s || i.name.toLowerCase().includes(s)) && (q.vegOnly !== "true" || i.tag === "Veg"));
    },
    async getCategories() { return [...new Set(items.map((i) => i.category))].map((category) => ({ category, icon: "plate" })); },
    async getStructure() { return { sections: [...new Set(items.map((i) => i.category))].map((name) => ({ name, count: items.filter((i) => i.category === name).length, subcategories: [] })) }; },
    async getBestSellers() { return { items: [] }; },
    async quote(clean) { const lines = priceOf(clean.items); return { items: lines, ...totals(lines) }; },
    async placeOrder(clean) {
      for (const { order } of orders.values()) if (order.idempotencyKey === clean.idempotencyKey) return order; // duplicate-safe
      if (!open) throw new HttpError(400, "Delivery is not available right now", "DELIVERY_DISABLED");
      const a = clean.address;
      const km = haversineKm({ lat: rule.latitude, lng: rule.longitude }, { lat: a.lat, lng: a.lng });
      if (km * 1000 > rule.deliveryRange) throw new HttpError(403, `Sorry, we deliver only within ${(rule.deliveryRange / 1000).toFixed(1)} km`, "OUTSIDE_DELIVERY_RANGE");
      const lines = priceOf(clean.items), t = totals(lines);
      const _id = crypto.randomBytes(12).toString("hex"), token = crypto.randomBytes(16).toString("hex");
      const order = { _id, orderId: `${slug.slice(5, 8).toUpperCase()}-${orders.size + 1}`, orderType: "ONLINE", paymentMethod: clean.paymentMethod,
        paymentStatus: "PENDING_VERIFICATION", items: lines, ...t, createdAt: new Date(now()).toISOString(), guestAccessToken: token, idempotencyKey: clean.idempotencyKey,
        deliveryAddress: { address: `${a.house}, ${a.area}, ${a.city} - ${a.pincode}`, landmark: a.landmark, latitude: a.lat, longitude: a.lng, contactName: a.name, contactPhone: a.phone } };
      orders.set(_id, { order, token, step: 0, createdMs: now() });
      return order;
    },
    async getOrder(id, req) { return view(find(id, req)); },
    async getMyOrders() { return []; },
    async getDelivery(id, req) { return deliveryView(find(id, req)); },
    async trackByToken(token) {
      const m = /^trk-([a-f0-9]{24})-/.exec(token || ""); const e = m && orders.get(m[1]);
      if (!e) throw new HttpError(404, "This tracking link is not valid", "TRACKING_INVALID");
      const { trackingToken, ...v } = deliveryView(e); if (v.rider) delete v.rider.phone; return v; // public view: no phone
    },
    openTracking(token, { onLocation, onStatus, onState }) {
      const m = /^trk-([a-f0-9]{24})-/.exec(token || ""); if (!m) throw new HttpError(404, "This tracking link is not valid", "TRACKING_INVALID");
      const id = m[1], loc = (oid, p) => oid === id && onLocation(p), st = (oid) => oid === id && onStatus({ orderId: id }), state = (v) => onState(v);
      bus.on("location", loc); bus.on("status", st); bus.on("state", state); setTimeout(() => onState(true), 0);
      return { close: () => { bus.off("location", loc); bus.off("status", st); bus.off("state", state); } };
    },
    async initiatePayment(id, req) {
      const e = find(id, req);
      if (e.order.paymentMethod !== "Online") throw new HttpError(400, "This order is not an online-payment order", "NOT_ONLINE");
      return { redirectUrl: `https://pay.example.invalid/mock/${id}` };
    },
    async getPaymentStatus(id, req) { const e = find(id, req); return { paymentStatus: view(e).paymentStatus, paymentMethod: e.order.paymentMethod, paymentState: e.payFailed ? "FAILED" : e.order.paymentStatus === "PAID" ? "SUCCESS" : "PENDING" }; },
    async firebaseVerify() { throw new HttpError(501, "Login is not required for demo restaurants", "NOT_SUPPORTED"); },
  };
}
