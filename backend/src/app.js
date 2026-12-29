import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { publicView, SLUG_RE } from "./registry.js";
import { createAdapterFor } from "./adapters/index.js";
import { sanitizeOrderInput, sanitizeAddress } from "./adapters/orderInput.js";
import { checkServiceability } from "./serviceability.js";
import { haversineKm, validCoord } from "./geo.js";
import { HttpError } from "./errors.js";
import { createRouteService } from "./tracking/route.js";
import { clientView } from "./tracking/view.js";

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const limiter = (windowMs, max) => rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { message: "Too many requests — please slow down", code: "RATE_LIMITED" } });
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
/** Delivery fee = per-km rate × the straight-line distance the serviceability check measured (₹, rounded). null when unknown. */
export const feeOf = (restaurant, svc) => (restaurant.delivery.feePerKm && svc.deliverable === true && svc.distanceKm != null ? Math.round(restaurant.delivery.feePerKm * svc.distanceKm) : null);
const STATUS_BY_CODE = { OUTSIDE_RANGE: 403, PINCODE_NOT_SERVED: 403, DELIVERY_DISABLED: 400, NOT_CONFIGURED: 503, NO_PAYMENT_METHOD: 400, RESTAURANT_UNREACHABLE: 503, ADDRESS_NEEDED: 400, PINCODE_NEEDED: 400, LOCATION_PIN_NEEDED: 400, CLOSED: 400 };

export function createApp({ env, registry, adapterFactory = createAdapterFor, now = Date.now, routeFetch = fetch }) {
  const app = express();
  app.disable("x-powered-by");
  if (env.isProd) app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({
    origin(origin, cb) {
      if (!origin || env.corsOrigins.includes(origin) || (!env.isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))) return cb(null, true);
      cb(null, false);
    },
    allowedHeaders: ["content-type", "authorization", "x-guest-order-token"], methods: ["GET", "POST", "OPTIONS"],
  }));
  app.use(express.json({ limit: "64kb" }));
  app.use("/api", limiter(15 * 60 * 1000, 900));

  const adapters = new Map();
  const adapterFor = (r) => { if (!adapters.has(r.slug)) adapters.set(r.slug, adapterFactory(r, { timeoutMs: env.upstreamTimeoutMs })); return adapters.get(r.slug); };
  app.locals.adapterFor = adapterFor;
  const computeRoute = createRouteService({ key: env.googleServerKey, fetchImpl: routeFetch, now });
  app.get("/api/health", (_req, res) => res.json({ ok: true, restaurants: registry.all().length }));

  // ── Live restaurant data (cached) ────────────────────────────────────────
  const profiles = new Map(); // slug -> { at, profile, err }
  const logged = new Set();
  const liveProfile = async (r, ttl = 30_000) => {
    const hit = profiles.get(r.slug);
    if (hit && now() - hit.at < ttl) return hit;
    let entry;
    try { entry = { at: now(), profile: await Promise.race([adapterFor(r).getProfile(), new Promise((_, rej) => setTimeout(() => rej(new HttpError(504, "slow", "UPSTREAM_UNREACHABLE")), 3000))]), err: null }; }
    catch (e) { entry = { at: now(), profile: null, err: e.code || "UPSTREAM_UNREACHABLE" }; }
    if (entry.err && !logged.has(`${r.slug}:${entry.err}`)) { logged.add(`${r.slug}:${entry.err}`); console.warn(`[ezRunner] ${r.slug}: restaurant API ${entry.err === "UPSTREAM_NOT_API" ? "answered, but it is NOT the restaurant API (wrong server/port in the URL env var?)" : "is not reachable"}`); }
    profiles.set(r.slug, entry);
    return entry;
  };
  const digests = new Map();
  const digestOf = async (r) => {
    const hit = digests.get(r.slug);
    if (hit && now() - hit.at < 300_000) return hit.d;
    let d = { items: [], categories: [], priceForOne: null };
    try {
      const a = adapterFor(r);
      const [menu, cats] = await Promise.all([a.getMenu({}), a.getCategories().catch(() => [])]);
      const items = (Array.isArray(menu) ? menu : []).filter((i) => i && i._id && i.isAvailable !== false && !(i.stockTracked && !i.stockAvailable))
        .slice(0, 300).map((i) => ({ _id: String(i._id), name: i.name, price: Number(i.price) || 0, originalPrice: i.originalPrice || null, image: i.image || "", tag: i.tag || "", rating: Number(i.rating) || 0, category: i.category || "", isMostPopular: Boolean(i.isMostPopular), isChefsPick: Boolean(i.isChefsPick), hasAddons: Array.isArray(i.addons) && i.addons.length > 0 }));
      const counts = new Map(); for (const i of items) counts.set(i.category, (counts.get(i.category) || 0) + 1);
      d = { items, categories: [...counts.entries()].filter(([n]) => n).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count), priceForOne: median(items.map((i) => i.price).filter((p) => p > 0)) };
      void cats;
    } catch { /* keep empty digest; retried after TTL */ }
    digests.set(r.slug, { at: now(), d });
    return d;
  };

  const parseAddress = (q) => {
    const lat = Number(q.lat), lng = Number(q.lng);
    const pin = /^\d{6}$/.test(String(q.pincode || "")) ? String(q.pincode) : undefined;
    return (validCoord({ lat, lng }) && q.lat !== undefined && q.lat !== "") || pin ? { ...(validCoord({ lat, lng }) && q.lat !== "" && q.lat !== undefined ? { lat, lng } : {}), pincode: pin } : null;
  };

  const card = async (r, address) => {
    const { profile: p, err } = await liveProfile(r);
    const v = publicView(r), dg = await digestOf(r);
    const lat = Number(p?.latitude), lng = Number(p?.longitude);
    const coords = validCoord(v.coordinates) ? v.coordinates : p && p.latitude != null && validCoord({ lat, lng }) ? { lat, lng } : null;
    const svc = checkServiceability(r, p, address);
    const reason = !p ? (err === "UPSTREAM_NOT_API" ? "Temporarily unavailable" : "Not reachable right now") : null;
    return {
      ...v, logo: v.logo || p?.logo || p?.logoUrl || null, address: v.address || p?.address || null, city: v.city || p?.city || null, coordinates: coords,
      contact: { phone: v.contact.phone || p?.phone || null, email: v.contact.email || p?.email || null },
      availability: p ? (svc.acceptingOrders || svc.deliverable === null ? "available" : "unavailable") : "unavailable", unavailableReason: reason,
      delivery: {
        ...svc, avgDeliveryMinutes: p?.avgDeliveryTime ? Number(p.avgDeliveryTime) : null, minOrderAmount: p ? Number(p.minOrderAmount) || 0 : null,
        paymentMethods: p?.deliveryPayment?.methods || [], deliveryFee: feeOf(r, svc), feePerKm: r.delivery.feePerKm,
      },
      priceForOne: dg.priceForOne, images: dg.items.filter((i) => i.image).slice(0, 4).map((i) => i.image), topCategories: dg.categories.slice(0, 3).map((c) => c.name), dishCount: dg.items.length, rating: null,
    };
  };

  // ── Discovery ────────────────────────────────────────────────────────────
  const cards = (address) => Promise.all(registry.all().map((r) => card(r, address)));
  const withDistance = (list, address) => (address?.lat !== undefined ? list.map((r) => ({ ...r, distanceKm: r.coordinates ? Math.round(haversineKm({ lat: address.lat, lng: address.lng }, r.coordinates) * 10) / 10 : null })) : list);

  app.get("/api/restaurants", wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 80);
    const category = String(req.query.category || "").trim().toLowerCase().slice(0, 60);
    const address = parseAddress(req.query);
    let list = withDistance(await cards(address), address);
    if (q || category) {
      const dg = new Map(await Promise.all(registry.all().map(async (r) => [r.slug, await digestOf(r)])));
      list = list.filter((r) => {
        const d = dg.get(r.slug);
        const hay = [r.name, r.nameBn, r.description, ...r.cuisines, ...(d?.categories.map((c) => c.name) || []), ...(d?.items.map((i) => i.name) || [])].filter(Boolean).join(" ").toLowerCase();
        return (!q || hay.includes(q)) && (!category || (d?.categories || []).some((c) => c.name.toLowerCase() === category));
      });
    }
    if (req.query.deliverable === "true") list = list.filter((r) => r.delivery.deliverable === true);
    if (req.query.accepting === "true") list = list.filter((r) => r.availability === "available" && r.delivery.acceptingOrders);
    const maxT = Number(req.query.maxMinutes), maxP = Number(req.query.maxPrice);
    if (maxT > 0) list = list.filter((r) => r.delivery.avgDeliveryMinutes != null && r.delivery.avgDeliveryMinutes <= maxT);
    if (maxP > 0) list = list.filter((r) => r.priceForOne != null && r.priceForOne <= maxP);
    const sort = String(req.query.sort || "relevance");
    const num = (x) => (x == null ? Infinity : x);
    const rank = (r) => (r.delivery.deliverable === true ? 0 : r.delivery.deliverable === null ? 1 : 2);
    const by = { distance: (a, b) => num(a.distanceKm) - num(b.distanceKm), time: (a, b) => num(a.delivery.avgDeliveryMinutes) - num(b.delivery.avgDeliveryMinutes), price: (a, b) => num(a.priceForOne) - num(b.priceForOne) }[sort];
    list.sort((a, b) => rank(a) - rank(b) || (by ? by(a, b) : num(a.distanceKm) - num(b.distanceKm)));
    res.json({ restaurants: list });
  }));

  // Everything the home page needs, from REAL restaurant menus (no fabricated sections).
  app.get("/api/home", wrap(async (req, res) => {
    const address = parseAddress(req.query);
    const list = withDistance(await cards(address), address);
    const ok = new Set(list.filter((r) => r.delivery.deliverable !== false && r.availability === "available").map((r) => r.slug));
    const catMap = new Map(), dishes = [];
    for (const r of registry.all()) {
      if (!ok.has(r.slug)) continue;
      const d = await digestOf(r), c = list.find((x) => x.slug === r.slug);
      for (const k of d.categories) { const e = catMap.get(k.name.toLowerCase()) || { name: k.name, restaurants: 0, dishes: 0, image: null }; e.restaurants += 1; e.dishes += k.count; if (!e.image) e.image = d.items.find((i) => i.category === k.name && i.image)?.image || null; catMap.set(k.name.toLowerCase(), e); }
      for (const i of d.items) dishes.push({ ...i, restaurant: { slug: r.slug, name: c.name, logo: c.logo } });
    }
    const disc = (i) => (i.originalPrice && i.originalPrice > i.price ? Math.round((1 - i.price / i.originalPrice) * 100) : 0);
    const score = (i) => (i.isMostPopular ? 2 : 0) + (i.isChefsPick ? 1 : 0) + i.rating;
    res.json({
      restaurants: list,
      categories: [...catMap.values()].sort((a, b) => b.dishes - a.dishes).slice(0, 16),
      dishes: dishes.filter((i) => i.image).sort((a, b) => score(b) - score(a)).slice(0, 12),
      offers: dishes.filter((i) => disc(i) > 0).sort((a, b) => disc(b) - disc(a)).slice(0, 12).map((i) => ({ ...i, discountPct: disc(i) })),
    });
  }));

  app.get("/api/search", wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 80);
    if (q.length < 2) return res.json({ restaurants: [], dishes: [] });
    const address = parseAddress(req.query);
    const list = withDistance(await cards(address), address), dishes = [];
    for (const r of registry.all()) {
      const c = list.find((x) => x.slug === r.slug);
      if (c.delivery.deliverable === false) continue;
      for (const i of (await digestOf(r)).items) if (i.name.toLowerCase().includes(q)) dishes.push({ ...i, restaurant: { slug: r.slug, name: c.name, logo: c.logo } });
    }
    res.json({ restaurants: list.filter((r) => [r.name, ...r.cuisines, ...r.topCategories].join(" ").toLowerCase().includes(q)), dishes: dishes.slice(0, 40) });
  }));

  app.get("/api/filters", wrap(async (_req, res) => {
    const cats = new Map();
    for (const r of registry.all()) for (const c of (await digestOf(r)).categories) cats.set(c.name.toLowerCase(), c.name);
    res.json({ categories: [...cats.values()].sort() });
  }));

  const restaurantOr404 = (slug) => {
    const r = SLUG_RE.test(slug) ? registry.get(slug) : null;
    if (!r) throw new HttpError(404, "Restaurant not found", "RESTAURANT_NOT_FOUND");
    return r;
  };
  app.get("/api/restaurants/:slug", wrap(async (req, res) => res.json({ restaurant: await card(restaurantOr404(req.params.slug), parseAddress(req.query)) })));

  // ── Restaurant-scoped API: /api/r/:slug/* ───────────────────────────────
  const r = express.Router({ mergeParams: true });
  r.use((req, _res, next) => { req.restaurant = restaurantOr404(req.params.slug); req.adapter = adapterFor(req.restaurant); next(); });
  r.get("/profile", wrap(async (req, res) => { const p = (await liveProfile(req.restaurant)).profile; if (!p) throw new HttpError(503, `${req.restaurant.name} is not reachable right now`, "UPSTREAM_UNREACHABLE"); res.json({ data: p }); }));
  r.get("/menu", wrap(async (req, res) => res.json(await req.adapter.getMenu({ search: String(req.query.search || "").slice(0, 80), vegOnly: req.query.vegOnly }, req))));
  r.get("/menu/categories", wrap(async (req, res) => res.json(await req.adapter.getCategories(req))));
  r.get("/menu/structure", wrap(async (req, res) => res.json(await req.adapter.getStructure(req))));
  r.get("/menu/best-sellers", wrap(async (req, res) => res.json(await req.adapter.getBestSellers(req))));

  /** Can this restaurant deliver to this address? (the restaurant's backend re-validates when the order is placed) */
  const deliveryCheck = async (restaurant, address, { now: n } = {}) => {
    const { profile } = await liveProfile(restaurant, 10_000);
    const svc = checkServiceability(restaurant, profile, address ? { lat: address.lat, lng: address.lng, pincode: address.pincode } : null, n);
    return { profile, svc, summary: { ...svc, avgDeliveryMinutes: profile?.avgDeliveryTime ? Number(profile.avgDeliveryTime) : null, minOrderAmount: profile ? Number(profile.minOrderAmount) || 0 : null, paymentMethods: profile?.deliveryPayment?.methods || [], deliveryFee: feeOf(restaurant, svc), feePerKm: restaurant.delivery.feePerKm } };
  };
  r.post("/delivery/check", limiter(60 * 1000, 60), wrap(async (req, res) => {
    const a = sanitizeAddress(req.body?.address, { required: false, needPin: false });
    res.json((await deliveryCheck(req.restaurant, a)).summary);
  }));

  r.post("/orders/quote", limiter(60 * 1000, 60), wrap(async (req, res) => {
    const clean = sanitizeOrderInput(req.body, req.restaurant, { forOrder: false });
    const { summary, svc } = await deliveryCheck(req.restaurant, clean.address);
    if (svc.deliverable === false) throw new HttpError(STATUS_BY_CODE[svc.code] || 400, svc.message, svc.code);
    const quote = await req.adapter.quote(clean, req);
    const shortfall = Math.max(0, (summary.minOrderAmount || 0) - Number(quote.subtotal || 0));
    const fee = summary.deliveryFee || 0;
    res.json({ ...quote, deliveryFee: summary.deliveryFee, payableTotal: Math.round((Number(quote.total) + fee) * 100) / 100, delivery: { ...summary, minOrderShortfall: shortfall } });
  }));

  r.post("/orders", limiter(10 * 60 * 1000, 20), wrap(async (req, res) => {
    const clean = sanitizeOrderInput(req.body, req.restaurant, { forOrder: true });
    const { svc, profile, summary } = await deliveryCheck(req.restaurant, clean.address);
    if (svc.deliverable !== true) throw new HttpError(STATUS_BY_CODE[svc.code] || 400, svc.message, svc.code);
    if (!svc.acceptingOrders) throw new HttpError(400, `${req.restaurant.name} is closed right now`, "RESTAURANT_CLOSED");
    const allowed = profile?.deliveryPayment?.methods;
    if (Array.isArray(allowed) && !allowed.includes(clean.paymentMethod)) throw new HttpError(400, "That payment method isn't available for delivery at this restaurant", "PAYMENT_METHOD_NOT_ALLOWED");
    // The per-km fee is ezRunner's; the restaurant backend has no field for it. It is always paid in CASH to the delivery partner
    // (an online payment only covers the restaurant's own order total) and is written into the order notes for the restaurant.
    if (summary.deliveryFee > 0) clean.feeNote = `ezRunner delivery fee Rs ${summary.deliveryFee} (Rs ${summary.feePerKm}/km x ${summary.distanceKm} km) - collect in CASH from customer${clean.paymentMethod === "Online" ? "; order total is paid online" : " together with the order total"}`;
    const quote = await req.adapter.quote(clean, req); // server-side price + minimum-order validation
    const min = Number(profile?.minOrderAmount) || 0;
    if (Number(quote.subtotal) < min) throw new HttpError(400, `Minimum order is ₹${min} (your items total ₹${quote.subtotal})`, "MIN_ORDER");
    res.status(201).json(await req.adapter.placeOrder(clean, req));
  }));

  // The restaurant backend only checks guest order ownership "if a token was supplied" (legacy). ezRunner never reads an order without a credential.
  const needCredential = (req, _res, next) => (req.headers.authorization || req.headers["x-guest-order-token"] ? next() : next(new HttpError(401, "Log in to view this order", "ORDER_CREDENTIAL_REQUIRED")));
  r.get("/orders/my", wrap(async (req, res) => res.json(await req.adapter.getMyOrders(req))));
  r.get("/orders/:id", needCredential, wrap(async (req, res) => res.json(await req.adapter.getOrder(req.params.id, req))));
  r.get("/delivery/orders/:id", needCredential, wrap(async (req, res) => res.json(await req.adapter.getDelivery(req.params.id, req))));
  // Route + Google ETA from the rider's real position to the customer (Routes API, server key). Authorized as the order's owner; nothing is invented.
  r.get("/delivery/orders/:id/route", needCredential, limiter(60 * 1000, 30), wrap(async (req, res) => {
    const cv = clientView(await req.adapter.getDelivery(req.params.id, req), { nowMs: now(), staleSeconds: env.trackStaleSeconds });
    if (cv.pending || cv.ended) return res.json({ available: false, reason: cv.ended ? "DELIVERY_ENDED" : "RIDER_NOT_ASSIGNED" });
    if (!cv.rider) return res.json({ available: false, reason: "RIDER_NOT_ASSIGNED" });
    if (!cv.rider.location) return res.json({ available: false, reason: "NO_RIDER_LOCATION" });
    res.json(await computeRoute(`${req.restaurant.slug}:${req.params.id}`, cv.rider.location, cv.destination));
  }));
  r.get("/delivery/track/:token", limiter(60 * 1000, 60), wrap(async (req, res) => res.json(await req.adapter.trackByToken(req.params.token))));
  const needOnline = (req) => { if (!req.restaurant.capabilities.onlinePayment) throw new HttpError(400, "Online payment isn't enabled for this restaurant on ezRunner", "ONLINE_PAYMENT_DISABLED"); };
  r.post("/payments/initiate", limiter(10 * 60 * 1000, 20), wrap(async (req, res) => { needOnline(req); res.json(await req.adapter.initiatePayment(String(req.body?.orderId || ""), req)); }));
  r.get("/payments/status/:id", needCredential, wrap(async (req, res) => { needOnline(req); res.json(await req.adapter.getPaymentStatus(req.params.id, req)); }));
  r.post("/auth/firebase-verify", limiter(15 * 60 * 1000, 30), wrap(async (req, res) => res.json(await req.adapter.firebaseVerify(req.body))));
  app.use("/api/r/:slug", r);

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found", "NOT_FOUND")));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON", code: "BAD_JSON" });
    if (err?.type === "entity.too.large") return res.status(413).json({ message: "Request too large", code: "TOO_LARGE" });
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error("[ezRunner]", err);
    res.status(status).json({ message: status === 500 ? "Something went wrong" : err.message, ...(err.code && { code: err.code }) });
  });
  return app;
}
