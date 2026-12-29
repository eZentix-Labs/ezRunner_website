// Adapter for a Zen OS restaurant backend (the Hotel KHOAI contract, verified by reading its routes/services).
// Canonical ezRunner contract == this contract; other backends map INTO it. Input arrives already validated
// (sanitizeOrderInput) — this file only translates to the upstream's shapes.
import { io as socketClient } from "socket.io-client";
import { HttpError } from "../errors.js";
import { toZenosBody } from "./orderInput.js";

const MONGO_ID = /^[a-f0-9]{24}$/i;
const TRACK_TOKEN = /^[a-f0-9]{24}\.\d{1,6}\.[A-Za-z0-9_-]{32}$/;
const FORWARD_HEADERS = ["authorization", "x-guest-order-token"]; // the only request headers sent upstream

// The upstream returns the WHOLE profile document (UPI id, internals…) — the browser gets only this whitelist.
const PROFILE_FIELDS = [
  "restaurantName", "logo", "logoUrl", "address", "city", "phone", "email", "banners", "services", "latitude", "longitude",
  "deliveryRange", "avgDeliveryTime", "minOrderAmount", "openingTime", "closingTime", "timezone",
  "phonePeEnabled", "deliveryPayment", "gstRate", "serviceCharge",
];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));

export function createZenosAdapter(restaurant, { timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const base = restaurant.apiUrl;

  async function call(path, { method = "GET", query, body, req } = {}) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const headers = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    for (const h of FORWARD_HEADERS) if (req?.headers?.[h]) headers[h] = String(req.headers[h]);
    let res;
    try {
      res = await fetchImpl(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs), redirect: "error" });
    } catch (err) {
      throw new HttpError(err?.name === "TimeoutError" ? 504 : 502, `${restaurant.name} is not reachable right now`, "UPSTREAM_UNREACHABLE");
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    if (res.ok && data === null) throw new HttpError(502, `${restaurant.name}'s server did not answer like the restaurant API`, "UPSTREAM_NOT_API");
    if (!res.ok) {
      if (res.status >= 500) throw new HttpError(502, `${restaurant.name} had a problem — please try again`, "UPSTREAM_ERROR");
      throw new HttpError(res.status, String(data?.message || "Request failed").slice(0, 300), data?.code);
    }
    return data;
  }

  return {
    kind: "zenos",
    /** Public profile. A 404 here means the configured URL is not this restaurant's API (wrong server / port). */
    async getProfile() {
      try { const d = await call("/admin/restaurant/profile"); return pick(d?.data || {}, PROFILE_FIELDS); }
      catch (e) { if (e.status === 404) throw new HttpError(502, "Configured URL is not the restaurant API", "UPSTREAM_NOT_API"); throw e; }
    },
    getMenu: (q, req) => call("/menu", { query: { search: q.search, vegOnly: q.vegOnly === "true" ? "true" : undefined }, req }),
    getCategories: (req) => call("/menu/categories", { req }),
    getStructure: (req) => call("/menu/structure", { req }),
    getBestSellers: (req) => call("/menu/best-sellers", { req }),
    quote: (clean, req) => call("/orders/quote", { method: "POST", body: toZenosBody(clean, { forOrder: false }), req }),
    placeOrder: (clean, req) => call("/orders", { method: "POST", body: toZenosBody(clean, { forOrder: true }), req }),
    getOrder(id, req) { if (!MONGO_ID.test(id)) throw new HttpError(400, "Invalid order id", "BAD_ID"); return call(`/orders/${id}`, { req }); },
    getMyOrders: (req) => call("/orders/my", { req }),
    /** Delivery lifecycle (owner only). */
    getDelivery(id, req) { if (!MONGO_ID.test(id)) throw new HttpError(400, "Invalid order id", "BAD_ID"); return call(`/delivery/orders/${id}`, { req }); },
    trackByToken(token) { if (!TRACK_TOKEN.test(token)) throw new HttpError(404, "This tracking link is not valid", "TRACKING_INVALID"); return call(`/delivery/track/${token}`); },
    /**
     * Subscribe (server-side) to the restaurant backend's tracking room for ONE delivery, authorised by that delivery's signed tracking
     * token. Receives only that job's rider GPS + status events. Reconnects with back-off and re-joins on every reconnect.
     */
    openTracking(token, { onLocation, onStatus, onState }) {
      if (!TRACK_TOKEN.test(token)) throw new HttpError(404, "This tracking link is not valid", "TRACKING_INVALID");
      const u = new URL(base);
      const prefix = u.pathname.replace(/\/api\/?$/, "").replace(/\/$/, "");
      const socket = socketClient(u.origin, { path: `${prefix}/socket.io`, transports: ["websocket"], reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 15000, timeout: timeoutMs });
      socket.on("connect", () => socket.emit("join-tracking", { token }, (ack) => onState(Boolean(ack?.ok))));
      socket.on("disconnect", (reason) => {
        onState(false);
        // socket.io only auto-reconnects after network/transport drops; when the SERVER closes the socket we must reconnect ourselves.
        if (reason === "io server disconnect") setTimeout(() => { if (!socket.active && !socket.connected) socket.connect(); }, 1000);
      });
      socket.on("connect_error", () => onState(false));
      socket.on("delivery:location_updated", (p) => onLocation(p));
      socket.on("delivery:status_updated", (p) => onStatus(p));
      return { close: () => socket.close() };
    },
    /** PhonePe hosted checkout. NOTE: the restaurant's backend sends the customer back to ITS OWN CLIENT_URL. */
    initiatePayment(id, req) { if (!MONGO_ID.test(id)) throw new HttpError(400, "Invalid order id", "BAD_ID"); return call("/payments/phonepe/initiate", { method: "POST", body: { orderId: id }, req }); },
    getPaymentStatus(id, req) { if (!MONGO_ID.test(id)) throw new HttpError(400, "Invalid order id", "BAD_ID"); return call(`/payments/phonepe/status/${id}`, { req }); },
    firebaseVerify(body) {
      const t = typeof body?.firebaseToken === "string" ? body.firebaseToken : "";
      if (t.length < 20 || t.length > 5000) throw new HttpError(400, "Invalid login token", "BAD_TOKEN");
      const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : undefined;
      return call("/auth/firebase-verify", { method: "POST", body: { firebaseToken: t, name } });
    },
  };
}
