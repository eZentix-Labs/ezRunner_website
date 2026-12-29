import test from "node:test";
import assert from "node:assert/strict";
import { serve, addr, IN_SPICE, IN_CAFE, FAR } from "./helpers.js";

const line = (id, qty = 1) => ({ menuItemId: id, qty });
const key = () => "idem-" + Math.random().toString(36).slice(2, 12);
const body = (items, a, extra = {}) => ({ items, address: a, paymentMethod: "Cash", idempotencyKey: key(), ...extra });
const menuOf = async (s, slug) => (await s.call(`/api/r/${slug}/menu`)).body;
const biryani = (m) => m.find((i) => i.name === "Chicken Biryani")._id;

test("restaurant A journey: quote → order → status flow → delivered", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-spice");
  const items = [line(biryani(m))];
  const q = await s.call("/api/r/demo-spice/orders/quote", { method: "POST", body: { items, address: addr(IN_SPICE) } });
  assert.equal(q.status, 200); assert.equal(q.body.subtotal, 220); assert.equal(q.body.delivery.deliverable, true); assert.equal(q.body.delivery.deliveryFee, null);
  const o = await s.call("/api/r/demo-spice/orders", { method: "POST", body: body(items, addr(IN_SPICE)) });
  assert.equal(o.status, 201); assert.equal(o.body.orderType, "ONLINE"); assert.equal(o.body.deliveryAddress.contactPhone, "9876543210");
  const H = { "x-guest-order-token": o.body.guestAccessToken }, id = o.body._id;
  const status = async () => (await s.call(`/api/r/demo-spice/orders/${id}`, { headers: H })).body.status;
  const dstatus = async () => (await s.call(`/api/r/demo-spice/delivery/orders/${id}`, { headers: H })).body.status;
  const seen = [];
  for (let i = 0; i < 6; i++) { seen.push([await status(), await dstatus()]); s.adapters["demo-spice"]._advance(id); }
  assert.deepEqual(seen.map((x) => x[0]), ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY", "READY", "DELIVERED"]);
  assert.deepEqual(seen.map((x) => x[1]), ["SEARCHING", "SEARCHING", "SEARCHING", "ASSIGNED", "PICKED_UP", "DELIVERED"]);
  assert.equal((await s.call(`/api/r/demo-spice/orders/${id}`, { headers: H })).body.paymentStatus, "PAID"); // COD settles only on delivery
});
test("restaurant B (separate backend) journey incl. online payment; failure never marks paid", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-cafe");
  const o = (await s.call("/api/r/demo-cafe/orders", { method: "POST", body: body([line(m[0]._id)], addr(IN_CAFE), { paymentMethod: "Online" }) })).body;
  const H = { "x-guest-order-token": o.guestAccessToken };
  const get = async () => (await s.call(`/api/r/demo-cafe/orders/${o._id}`, { headers: H })).body;
  assert.equal((await get()).status, "AWAITING_PAYMENT");
  assert.ok((await s.call("/api/r/demo-cafe/payments/initiate", { method: "POST", body: { orderId: o._id }, headers: H })).body.redirectUrl);
  s.adapters["demo-cafe"]._settlePayment(o._id, "FAILED");
  const st = (await s.call(`/api/r/demo-cafe/payments/status/${o._id}`, { headers: H })).body;
  assert.equal(st.paymentState, "FAILED"); assert.notEqual((await get()).paymentStatus, "PAID"); assert.equal((await get()).status, "AWAITING_PAYMENT");
  // the browser claiming success changes nothing — only the backend's verification does
  await s.call(`/api/r/demo-cafe/orders/${o._id}`, { method: "POST", body: { paymentStatus: "PAID" }, headers: H });
  assert.equal((await get()).status, "AWAITING_PAYMENT");
  s.adapters["demo-cafe"]._settlePayment(o._id, "SUCCESS");
  assert.equal((await get()).paymentStatus, "PAID"); assert.equal((await get()).status, "PENDING_CONFIRMATION");
});
test("online payment is refused where the restaurant has not enabled it", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-spice");
  const r = await s.call("/api/r/demo-spice/orders", { method: "POST", body: body([line(biryani(m))], addr(IN_SPICE), { paymentMethod: "Online" }) });
  assert.equal(r.status, 400); assert.equal(r.body.code, "PAYMENT_METHOD_NOT_ALLOWED");
  assert.equal((await s.call("/api/r/demo-spice/payments/initiate", { method: "POST", body: { orderId: "a".repeat(24) } })).body.code, "ONLINE_PAYMENT_DISABLED");
});
test("wrong PIN code, outside zone, invalid address, closed restaurant are all refused (and nothing is created)", async (t) => {
  let clock = 1_000_000; const s = await serve({ clock: () => clock }); t.after(s.close);
  const m = await menuOf(s, "demo-spice"), items = [line(biryani(m))];
  const place = (a, extra) => s.call("/api/r/demo-spice/orders", { method: "POST", body: body(items, a, extra) });
  let r = await place(addr({ ...IN_SPICE, pincode: "560001" })); assert.equal(r.status, 403); assert.equal(r.body.code, "PINCODE_NOT_SERVED");
  r = await place(addr(FAR)); assert.equal(r.status, 403); assert.equal(r.body.code, "OUTSIDE_RANGE");
  for (const [over, code] of [[{ phone: "123" }, "BAD_PHONE"], [{ pincode: "12" }, "BAD_PINCODE"], [{ house: "" }, "BAD_ADDRESS"], [{ city: "" }, "BAD_ADDRESS"], [{ name: "" }, "BAD_NAME"], [{ lat: undefined, lng: undefined }, "LOCATION_PIN_REQUIRED"]]) {
    r = await place(addr(IN_SPICE, over)); assert.equal(r.status, 400, JSON.stringify(over)); assert.equal(r.body.code, code);
  }
  assert.equal((await s.call("/api/r/demo-spice/orders", { method: "POST", body: { items, paymentMethod: "Cash", idempotencyKey: key() } })).body.code, "ADDRESS_REQUIRED");
  s.adapters["demo-spice"]._setOpen(false); clock += 60_000; // restaurant switched delivery off; cache expires
  r = await place(addr(IN_SPICE)); assert.equal(r.body.code, "DELIVERY_DISABLED");
  assert.equal(s.adapters["demo-spice"]._orders.size, 0);
});
test("minimum order is enforced from the restaurant's own configuration", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-spice"), naan = m.find((i) => i.name === "Butter Naan")._id;
  const q = (await s.call("/api/r/demo-spice/orders/quote", { method: "POST", body: { items: [line(naan)], address: addr(IN_SPICE) } })).body;
  assert.equal(q.delivery.minOrderAmount, 150); assert.equal(q.delivery.minOrderShortfall, 110);
  const r = await s.call("/api/r/demo-spice/orders", { method: "POST", body: body([line(naan)], addr(IN_SPICE)) });
  assert.equal(r.status, 400); assert.equal(r.body.code, "MIN_ORDER");
});
test("duplicate submission creates ONE order", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-spice"), b = body([line(biryani(m))], addr(IN_SPICE));
  const [a, c] = await Promise.all([1, 2].map(() => s.call("/api/r/demo-spice/orders", { method: "POST", body: b })));
  assert.equal(a.body._id, c.body._id); assert.equal(s.adapters["demo-spice"]._orders.size, 1);
});
test("dine-in / takeaway / table inputs are rejected — delivery only", async (t) => {
  const s = await serve(); t.after(s.close);
  const m = await menuOf(s, "demo-spice"), items = [line(biryani(m))];
  for (const orderType of ["DINE_IN", "TAKEAWAY", "ONLINE", "PICKUP"]) {
    const r = await s.call("/api/r/demo-spice/orders", { method: "POST", body: body(items, addr(IN_SPICE), { orderType, tableNo: "5", tableToken: "x" }) });
    assert.equal(r.status, 400, orderType); assert.equal(r.body.code, "ORDER_TYPE_UNSUPPORTED");
  }
  assert.equal((await s.call("/api/qr/resolve?r=demo-spice&table=5&t=x")).status, 404); // table QR endpoint no longer exists
  assert.equal((await s.call("/api/r/demo-spice/tables/5/validate")).status, 404);
  const cards = (await s.call("/api/restaurants")).body.restaurants;
  assert.ok(!JSON.stringify(cards).match(/DINE_IN|TAKEAWAY|orderTypes/));
});
test("data isolation: an order/token of restaurant A is useless at restaurant B", async (t) => {
  const s = await serve(); t.after(s.close);
  const mA = await menuOf(s, "demo-spice");
  const toB = await s.call("/api/r/demo-cafe/orders", { method: "POST", body: body([line(biryani(mA))], addr(IN_CAFE)) });
  assert.equal(toB.status, 400); assert.equal(toB.body.code, "ITEM_NOT_FOUND");
  const o = (await s.call("/api/r/demo-spice/orders", { method: "POST", body: body([line(biryani(mA))], addr(IN_SPICE)) })).body;
  assert.equal((await s.call(`/api/r/demo-cafe/orders/${o._id}`, { headers: { "x-guest-order-token": o.guestAccessToken } })).status, 404);
  assert.equal((await s.call(`/api/r/demo-cafe/delivery/orders/${o._id}`, { headers: { "x-guest-order-token": o.guestAccessToken } })).status, 404);
});
test("backend unavailable: clear 503/502, no order claimed", async (t) => {
  const { createAdapterFor } = await import("../src/adapters/index.js");
  const entries = [{ id: "dead", slug: "dead", name: "Dead", adapter: "zenos", apiUrlEnv: "DEAD_URL", capabilities: {} }];
  const s = await serve({ entries, envVars: { DEAD_URL: "http://dead.example/api" }, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl: async () => { throw new Error("ECONNREFUSED"); } }) }); t.after(s.close);
  const r = await s.call("/api/r/dead/orders", { method: "POST", body: body([line("m1")], addr(IN_SPICE)) });
  assert.equal(r.status, 503); assert.equal(r.body.code, "RESTAURANT_UNREACHABLE");
  assert.equal((await s.call("/api/r/dead/profile")).status, 503);
  assert.equal((await s.call("/api/r/dead/menu")).status, 502);
});
test("zenos adapter sends the delivery shape the real backend expects; client prices/status dropped", async (t) => {
  const { createAdapterFor } = await import("../src/adapters/index.js");
  const sent = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(url), j = (d, st = 200) => new Response(JSON.stringify(d), { status: st });
    if (init.body) sent.push({ path: u.pathname, body: JSON.parse(init.body) });
    if (u.pathname.endsWith("/admin/restaurant/profile")) return j({ data: { restaurantName: "Z", services: { delivery: true }, latitude: 22.57, longitude: 88.36, deliveryRange: 5000, minOrderAmount: 0, openingTime: "00:00", closingTime: "23:59", deliveryPayment: { methods: ["Cash"] }, upiId: "secret@upi" } });
    if (u.pathname.endsWith("/orders/quote")) return j({ subtotal: 100, total: 105 });
    if (u.pathname.endsWith("/orders")) return j({ _id: "a".repeat(24) }, 201);
    return j({}, 404);
  };
  const entries = [{ id: "zen", slug: "zen", name: "Z", adapter: "zenos", apiUrlEnv: "Z_URL", capabilities: {} }];
  const s = await serve({ entries, envVars: { Z_URL: "https://z.example/api" }, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) }); t.after(s.close);
  const r = await s.call("/api/r/zen/orders", { method: "POST", body: body([{ menuItemId: "m1", qty: 2, price: 0.01 }], addr(IN_SPICE), { total: 1, status: "COMPLETED", paymentStatus: "PAID" }) });
  assert.equal(r.status, 201);
  const o = sent.find((x) => x.path.endsWith("/orders") ).body;
  assert.equal(o.orderType, "ONLINE"); assert.deepEqual(o.items, [{ menuItemId: "m1", qty: 2 }]);
  assert.equal(o.delivery.latitude, 22.58); assert.equal(o.delivery.contactPhone, "9876543210"); assert.match(o.delivery.address, /12B, Park St, Central, Kolkata, West Bengal - 700001/);
  for (const k of ["total", "status", "paymentStatus", "source", "tableNo"]) assert.ok(!(k in o), k);
  assert.ok(!("upiId" in (await s.call("/api/r/zen/profile")).body.data));
});
test("only authorization + guest-order-token are forwarded; order id and tracking token are validated", async (t) => {
  const { createAdapterFor } = await import("../src/adapters/index.js");
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push({ url: String(url), headers: init.headers }); return new Response("[]", { status: 200 }); };
  const entries = [{ id: "zen", slug: "zen", name: "Z", adapter: "zenos", apiUrlEnv: "Z_URL", capabilities: {} }];
  const s = await serve({ entries, envVars: { Z_URL: "https://z.example/api" }, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) }); t.after(s.close);
  await s.call("/api/r/zen/menu?apiUrl=https://evil.example", { headers: { authorization: "Bearer T", cookie: "a=1", "x-guest-order-token": "G", "x-restaurant-slug": "other" } });
  const h = seen[0].headers; assert.equal(h.authorization, "Bearer T"); assert.ok(!h.cookie && !h["x-restaurant-slug"]); assert.ok(seen[0].url.startsWith("https://z.example/api/menu") && !seen[0].url.includes("evil"));
  assert.equal((await s.call("/api/r/zen/orders/..%2Fadmin")).status, 401); // no credential -> refused before anything upstream
  assert.equal((await s.call("/api/r/zen/orders/..%2Fadmin", { headers: { authorization: "Bearer T" } })).status, 400);
  assert.equal((await s.call("/api/r/zen/delivery/track/not-a-token")).status, 404);
  assert.equal(seen.length, 1);
  assert.equal(seen.length, 1);
});

test("delivery fee: ₹25/km from the measured distance, added server-side, always cash to the rider, noted for the restaurant", async (t) => {
  const { createAdapterFor } = await import("../src/adapters/index.js");
  const sent = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(url), j = (d, st = 200) => new Response(JSON.stringify(d), { status: st });
    if (init.body) sent.push({ path: u.pathname, body: JSON.parse(init.body) });
    if (u.pathname.endsWith("/admin/restaurant/profile")) return j({ data: { restaurantName: "Z", services: { delivery: true }, latitude: 22.5726, longitude: 88.3639, deliveryRange: 50000, openingTime: "00:00", closingTime: "23:59", deliveryPayment: { methods: ["Cash", "Online"] } } });
    if (u.pathname.endsWith("/orders/quote")) return j({ subtotal: 200, total: 210 });
    if (u.pathname.endsWith("/orders")) return j({ _id: "a".repeat(24) }, 201);
    return j({}, 404);
  };
  const entries = [{ id: "zen", slug: "zen", name: "Z", adapter: "zenos", apiUrlEnv: "Z_URL", capabilities: { onlinePayment: true }, delivery: { feePerKm: 25 } }];
  const s = await serve({ entries, envVars: { Z_URL: "https://z.example/api" }, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) }); t.after(s.close);
  const a = addr({ lat: 22.6626, lng: 88.3639, pincode: "700001" }); // ~10 km north
  const q = (await s.call("/api/r/zen/orders/quote", { method: "POST", body: { items: [line("m1")], address: a } })).body;
  assert.equal(q.delivery.distanceKm, 10); assert.equal(q.deliveryFee, 250); assert.equal(q.payableTotal, 460); assert.equal(q.total, 210);
  const on = await s.call("/api/r/zen/orders", { method: "POST", body: body([line("m1")], a, { paymentMethod: "Online" }) });
  assert.equal(on.status, 201); // online allowed: gateway covers the order total only
  assert.match(sent.filter((x) => x.body.idempotencyKey).at(-1).body.notes, /CASH.*order total is paid online/);
  assert.equal((await s.call("/api/r/zen/orders", { method: "POST", body: body([line("m1")], a) })).status, 201);
  const o = sent.filter((x) => x.path.endsWith("/orders") && x.body.idempotencyKey).at(-1).body;
  assert.match(o.notes, /delivery fee Rs 250 \(Rs 25\/km x 10 km\).*together with the order total/); assert.ok(!("deliveryFee" in o) && !("total" in o));
  const card = (await s.call("/api/restaurants/zen?lat=22.6626&lng=88.3639&pincode=700001")).body.restaurant;
  assert.equal(card.delivery.feePerKm, 25); assert.equal(card.delivery.deliveryFee, 250);
  assert.equal((await s.call("/api/restaurants/zen")).body.restaurant.delivery.deliveryFee, null); // unknown without an address
});

test("payment options follow the restaurant's own profile: cash only / online only / both", async (t) => {
  const { createAdapterFor } = await import("../src/adapters/index.js");
  let methods = ["Cash", "Online"];
  const fetchImpl = async (url, init) => {
    const u = new URL(url), j = (d, st = 200) => new Response(JSON.stringify(d), { status: st });
    if (u.pathname.endsWith("/admin/restaurant/profile")) return j({ data: { restaurantName: "Z", services: { delivery: true }, latitude: 22.5726, longitude: 88.3639, deliveryRange: 50000, openingTime: "00:00", closingTime: "23:59", deliveryPayment: { methods } } });
    if (u.pathname.endsWith("/orders/quote")) return j({ subtotal: 100, total: 100 });
    if (u.pathname.endsWith("/orders")) return j({ _id: "a".repeat(24), status: "AWAITING_PAYMENT" }, 201);
    return j({}, 404);
  };
  let clock = 1_000_000;
  const entries = [{ id: "zen", slug: "zen", name: "Z", adapter: "zenos", apiUrlEnv: "Z_URL", capabilities: { onlinePayment: true } }];
  const s = await serve({ entries, envVars: { Z_URL: "https://z.example/api" }, clock: () => clock, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) }); t.after(s.close);
  const a = addr(IN_SPICE);
  const offered = async () => { clock += 60_000; return (await s.call("/api/r/zen/delivery/check", { method: "POST", body: { address: a } })).body.paymentMethods; };
  const place = (m) => s.call("/api/r/zen/orders", { method: "POST", body: body([line("m1")], a, { paymentMethod: m }) });
  assert.deepEqual(await offered(), ["Cash", "Online"]); assert.equal((await place("Cash")).status, 201); assert.equal((await place("Online")).status, 201);
  methods = ["Online"]; assert.deepEqual(await offered(), ["Online"]);
  assert.equal((await place("Cash")).body.code, "PAYMENT_METHOD_NOT_ALLOWED"); assert.equal((await place("Online")).status, 201);
  methods = ["Cash"]; assert.deepEqual(await offered(), ["Cash"]);
  assert.equal((await place("Online")).body.code, "PAYMENT_METHOD_NOT_ALLOWED");
});
