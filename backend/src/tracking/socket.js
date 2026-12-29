// ezRunner Tracking Service: the customer's live channel (Socket.IO namespace /tracking).
//   restaurant backend (rider GPS, authorized there) --socket.io--> this service --socket.io--> customer's browser
// - A socket is authorized for exactly ONE order: the restaurant's own backend confirms the caller owns it (JWT / guest token).
// - Rooms are keyed by restaurant + order; the client cannot pick a room or send coordinates (no client->server location event).
// - Location events come only from the restaurant backend's tracking room; they are validated, ordered, and stop when the delivery ends.
import { Server } from "socket.io";
import { SLUG_RE } from "../registry.js";
import { clientView, normalizeLocation, ageOf, implausible } from "./view.js";

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const str = (v, max) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

export function attachTracking(httpServer, { env, registry, adapterFor, now = Date.now, staleSeconds = 90, pollMs = 20_000, maxPerIp = 20 }) {
  const io = new Server(httpServer, {
    serveClient: false,
    cors: { origin: (o, cb) => cb(null, !o || env.corsOrigins.includes(o) || (!env.isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o))), methods: ["GET", "POST"] },
  });
  const nsp = io.of("/tracking");
  const relays = new Map(); // `${slug}:${jobId}` -> { count, last, conn }
  const perIp = new Map();
  const room = (slug, orderId) => `trk:${slug}:${orderId}`;

  const acquire = (key, adapter, jobId, token, roomName, seed) => {
    const hit = relays.get(key);
    if (hit) { hit.count += 1; return hit; }
    const r = { count: 1, last: seed || null, live: false, conn: null };
    r.conn = adapter.openTracking(token, {
      onLocation: (p) => {
        if (p?.jobId && String(p.jobId) !== String(jobId)) return;             // never relay another job's position
        const loc = normalizeLocation(p?.location ?? p, now());
        if (!loc || (r.last && Date.parse(loc.at) <= Date.parse(r.last.at))) return; // bad coordinates or out-of-order -> dropped
        if (implausible(r.last, loc)) return;                                          // impossible jump (GPS glitch / spoof) -> dropped
        r.last = loc;
        nsp.to(roomName).emit("location", { location: { ...loc, ...ageOf(loc, now(), staleSeconds) }, serverNow: now() });
      },
      onStatus: () => refreshRoom(roomName),
      onState: (live) => { r.live = live; nsp.to(roomName).emit("upstream", { live }); },
    });
    relays.set(key, r);
    return r;
  };
  const release = (key) => { const r = relays.get(key); if (!r) return; if (--r.count <= 0) { try { r.conn?.close(); } catch { /* */ } relays.delete(key); } };
  const refreshRoom = async (roomName) => { for (const s of await nsp.in(roomName).fetchSockets()) s.data.refresh?.(); };

  // Authorize BEFORE the socket is admitted: the restaurant backend decides who owns the order.
  nsp.use(async (socket, next) => {
    const ip = socket.handshake.address;
    if ((perIp.get(ip) || 0) >= maxPerIp) return next(Object.assign(new Error("Too many connections"), { data: { code: "RATE_LIMITED" } }));
    const a = socket.handshake.auth || {};
    const slug = str(a.slug, 60), orderId = str(a.orderId, 64), token = str(a.token, 4000), guestToken = str(a.guestToken, 200);
    const deny = (code) => next(Object.assign(new Error(code), { data: { code } }));
    if (!slug || !SLUG_RE.test(slug) || !orderId || !ID_RE.test(orderId) || (!token && !guestToken)) return deny("UNAUTHORIZED");
    const restaurant = registry.get(slug);
    if (!restaurant) return deny("RESTAURANT_NOT_FOUND");
    const headers = { ...(token && { authorization: `Bearer ${token}` }), ...(guestToken && { "x-guest-order-token": guestToken }) };
    try {
      const adapter = adapterFor(restaurant);
      const view = await adapter.getDelivery(orderId, { headers });   // 401/403/404 here => not this customer's order
      socket.data = { slug, orderId, headers, adapter, restaurant, view };
      next();
    } catch (e) { deny(e.status === 401 || e.status === 403 || e.status === 404 ? "UNAUTHORIZED" : "UNAVAILABLE"); }
  });

  nsp.on("connection", (socket) => {
    const ip = socket.handshake.address; perIp.set(ip, (perIp.get(ip) || 0) + 1);
    const { slug, orderId, headers, adapter } = socket.data;
    const roomName = room(slug, orderId);
    socket.join(roomName);
    let relayKey = null, timer = null, closed = false, sig = "";

    const publish = (raw) => {
      const cv = clientView(raw, { nowMs: now(), staleSeconds });
      // Never show a snapshot position that is an impossible jump from the last position this service already relayed.
      const base = !cv.pending && relays.get(`${slug}:${cv.jobId}`)?.last, cur = cv.rider?.location;
      if (base && cur && cur.at !== base.at && implausible(base, cur)) cv.rider.location = { ...base, ...ageOf(base, now(), staleSeconds) };
      const s = JSON.stringify([cv.status, cv.orderStatus, cv.rider?.name, cv.rider?.location?.at, cv.ended]);
      if (s !== sig) { sig = s; socket.emit("snapshot", { view: cv, serverNow: now(), staleSeconds }); }
      return cv;
    };
    const attach = (raw, cv) => {
      if (relayKey || cv.pending || cv.ended || !raw.trackingToken) return;
      relayKey = `${slug}:${cv.jobId}`;
      const r = acquire(relayKey, adapter, cv.jobId, raw.trackingToken, roomName, cv.rider?.location ? normalizeLocation(cv.rider.location, now()) : null);
      socket.emit("upstream", { live: r.live });
    };
    const finish = (cv) => {
      if (closed) return;
      closed = true; clearInterval(timer);
      if (relayKey) { release(relayKey); relayKey = null; }
      socket.emit("ended", { status: cv.status });          // tracking stops: no more rider data after the delivery lifecycle ends
      setTimeout(() => socket.disconnect(true), 500);
    };
    const refresh = async () => {
      if (closed) return;
      try { const raw = await adapter.getDelivery(orderId, { headers }); const cv = publish(raw); if (cv.ended) return finish(cv); attach(raw, cv); }
      catch (e) { if (e.status === 401 || e.status === 403 || e.status === 404) finish({ status: "CLOSED" }); /* else keep the last known state */ }
    };
    socket.data.refresh = refresh;

    const first = publish(socket.data.view);
    if (first.ended) return finish(first);
    attach(socket.data.view, first);
    timer = setInterval(refresh, pollMs);                   // safety net for missed events / the job appearing after the order
    // Deliberately NO handlers for client-sent locations: customers cannot submit or influence rider coordinates.
    socket.on("disconnect", () => { clearInterval(timer); closed = true; if (relayKey) release(relayKey); perIp.set(ip, Math.max(0, (perIp.get(ip) || 1) - 1)); });
  });

  return { io, relays, close: () => new Promise((res) => io.close(res)) };
}
