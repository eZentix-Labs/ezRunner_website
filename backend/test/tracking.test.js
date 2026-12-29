import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Server as IoServer } from "socket.io";
import { serve, addr, IN_SPICE } from "./helpers.js";
import { createAdapterFor } from "../src/adapters/index.js";

const key = () => "idem-" + Math.random().toString(36).slice(2, 12);
const line = (id, qty = 1) => ({ menuItemId: id, qty });
const LOC = { latitude: 22.5801, longitude: 88.3702, heading: 90 };           // mocked coordinates: automated tests only
const fix = (over = {}) => ({ ...LOC, at: new Date().toISOString(), ...over });

/** Place a delivery order on demo-spice and return { id, token } (the guest order token the mock issues). */
async function order(s, slug = "demo-spice", pin = IN_SPICE) {
  const m = (await s.call(`/api/r/${slug}/menu`)).body;
  const o = (await s.call(`/api/r/${slug}/orders`, { method: "POST", body: { items: [line(m[0]._id, 2)], address: addr(pin), paymentMethod: "Cash", idempotencyKey: key() } })).body;
  assert.ok(o._id, "order placed");
  return { id: o._id, guestToken: o.guestAccessToken };
}
const advance = (s, slug, id, n) => { for (let i = 0; i < n; i++) s.adapters[slug]._advance(id); };
const loc = (events) => events.filter(([n]) => n === "location").map(([, p]) => p.location);

test("authentication: no credential / wrong token / other restaurant / bad ids are all refused before joining", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  await assert.rejects(s.track({ slug: "demo-spice", orderId: a.id }), { code: "UNAUTHORIZED" });
  await assert.rejects(s.track({ slug: "demo-spice", orderId: a.id, guestToken: "wrong" }), { code: "UNAUTHORIZED" });
  await assert.rejects(s.track({ slug: "demo-cafe", orderId: a.id, guestToken: a.guestToken }), { code: "UNAUTHORIZED" });   // right token, wrong restaurant
  await assert.rejects(s.track({ slug: "nope", orderId: a.id, guestToken: a.guestToken }), { code: "RESTAURANT_NOT_FOUND" });
  await assert.rejects(s.track({ slug: "demo-spice", orderId: "../admin", guestToken: a.guestToken }), { code: "UNAUTHORIZED" });
  await assert.rejects(s.track({ slug: "../x", orderId: a.id, guestToken: a.guestToken }), { code: "UNAUTHORIZED" });
  assert.equal(s.tracking.relays.size, 0);
});

test("customer isolation: a customer can only track their own order", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s), b = await order(s);
  await assert.rejects(s.track({ slug: "demo-spice", orderId: b.id, guestToken: a.guestToken }), { code: "UNAUTHORIZED" });
  const mine = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const theirs = await s.track({ slug: "demo-spice", orderId: b.id, guestToken: b.guestToken });
  advance(s, "demo-spice", a.id, 3); advance(s, "demo-spice", b.id, 3);
  s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "9000000011" });
  s.adapters["demo-spice"]._assignRider(b.id, { name: "Sita", phone: "9000000022" });
  await s.waitFor(() => mine.events.some(([n, p]) => n === "snapshot" && p.view.rider));
  s.adapters["demo-spice"]._emitLocation(a.id, fix());
  await s.waitFor(() => loc(mine.events).length);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(loc(mine.events).length, 1);
  assert.equal(loc(theirs.events).length, 0, "the other customer never receives this rider's position");
  const bSnap = theirs.events.filter(([n]) => n === "snapshot").at(-1)[1].view;
  assert.equal(bSnap.rider.name, "Sita"); assert.ok(!JSON.stringify(theirs.events).includes("Ravi"));
});

test("no rider assigned -> no rider marker data, ever (nothing simulated)", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const snap = (await s.waitFor(() => c.events.find(([n]) => n === "snapshot")))[1].view;
  assert.equal(snap.rider, null); assert.equal(snap.pending, false);
  advance(s, "demo-spice", a.id, 3);
  s.adapters["demo-spice"]._emitLocation(a.id, fix());           // a stray fix with no rider assigned
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(!c.events.some(([n, p]) => n === "snapshot" && p.view.rider?.location), "no rider location in any snapshot");
});

test("real-time delivery of valid rider locations, in order, with age info and sanitized snapshot (no OTP / token / phone leaks of others)", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 3);
  s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "9000000011" });
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const snap = (await s.waitFor(() => c.events.find(([n]) => n === "snapshot")))[1];
  assert.equal(snap.view.status, "ASSIGNED"); assert.equal(snap.view.rider.name, "Ravi");
  assert.equal(snap.view.restaurant.latitude, 22.5726); assert.ok(snap.view.destination.latitude);   // restaurant + customer pins
  assert.ok(!/trk-|trackingToken|otp/i.test(JSON.stringify(snap)));
  const t0 = Date.now();
  s.adapters["demo-spice"]._emitLocation(a.id, fix({ at: new Date(t0).toISOString() }));
  s.adapters["demo-spice"]._emitLocation(a.id, fix({ latitude: 22.5805, longitude: 88.3705, at: new Date(t0 + 5000).toISOString() }));
  await s.waitFor(() => loc(c.events).length >= 2);
  const got = loc(c.events);
  assert.deepEqual([got[0].latitude, got[0].longitude], [22.5801, 88.3702]); assert.equal(got[1].latitude, 22.5805);
  assert.equal(got[0].stale, false); assert.ok(Number.isInteger(got[0].ageSeconds));
  assert.ok(c.events.some(([n, p]) => n === "upstream" && p.live === true));
});

test("invalid coordinates, bad timestamps, out-of-order and other-job payloads are dropped", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => c.events.length);
  const ad = s.adapters["demo-spice"], now = Date.now();
  for (const bad of [{ latitude: 91, longitude: 88 }, { latitude: 22, longitude: 181 }, { latitude: NaN, longitude: 88 }, { latitude: "abc", longitude: 88 }, { latitude: 0, longitude: 0 }, { latitude: null, longitude: null }, { latitude: 22, longitude: 88, at: "not a date" }, { latitude: 22.5, longitude: 88.3, at: new Date(now + 3600_000).toISOString() }]) ad._emitLocation(a.id, fix(bad));
  ad._emitRaw(a.id, { jobId: "job-someone-else", location: fix() });   // a different job's position
  ad._emitRaw(a.id, "garbage"); ad._emitRaw(a.id, null);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(loc(c.events).length, 0, "nothing invalid reaches the customer");
  ad._emitLocation(a.id, fix({ at: new Date(now).toISOString() }));
  ad._emitLocation(a.id, fix({ latitude: 22.59, at: new Date(now - 10_000).toISOString() }));   // older than the last accepted fix
  await s.waitFor(() => loc(c.events).length);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(loc(c.events).length, 1, "only the valid, newest fix is relayed");
});

test("implausible GPS jumps (glitch / spoof) are filtered by ezRunner even if the restaurant backend accepted them", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s); advance(s, "demo-spice", a.id, 4); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const ad = s.adapters["demo-spice"], now = Date.now();
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken }); await s.waitFor(() => c.events.length);
  ad._emitLocation(a.id, fix({ at: new Date(now).toISOString() }));
  await s.waitFor(() => loc(c.events).length);
  ad._emitLocation(a.id, fix({ latitude: 25.0, longitude: 91.0, at: new Date(now + 2000).toISOString() }));       // ~400 km in 2 s
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(loc(c.events).length, 1, "the jump is not relayed");
  const second = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });                  // fresh snapshot while the backend now holds the jump
  const snap = (await s.waitFor(() => second.events.find(([n]) => n === "snapshot")))[1].view;
  assert.equal(snap.rider.location.latitude, LOC.latitude, "snapshots keep the last plausible position");
  ad._emitLocation(a.id, fix({ latitude: 22.5806, longitude: 88.3706, at: new Date(now + 15_000).toISOString() })); // normal movement continues
  await s.waitFor(() => loc(c.events).length >= 2);
  assert.equal(loc(c.events)[1].latitude, 22.5806);
});

test("customers cannot submit or manipulate rider coordinates", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const c1 = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const c2 = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => c1.events.length && c2.events.length);
  for (const ev of ["location", "delivery:location_updated", "join", "join-tracking"]) c1.socket.emit(ev, { latitude: 10, longitude: 10, at: new Date().toISOString(), token: "x", room: "trk:demo-spice:anything" });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(loc(c2.events).length, 0); assert.equal(loc(c1.events).length, 0);
  assert.equal(s.adapters["demo-spice"]._listeners(), 1, "only the server-side upstream subscription exists");
});

test("disconnected rider / interrupted upstream: customers are told, last known location is kept, recovery resumes updates", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 4); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });   // PICKED_UP
  const ad = s.adapters["demo-spice"];
  ad._setRiderLocation(a.id, fix());
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => c.events.some(([n, p]) => n === "upstream" && p.live));
  ad._setUpstream(false);
  await s.waitFor(() => c.events.some(([n, p]) => n === "upstream" && p.live === false));
  // a fresh connection during the outage still gets the last known location from the backend snapshot
  const late = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const snap = (await s.waitFor(() => late.events.find(([n]) => n === "snapshot")))[1].view;
  assert.equal(snap.rider.location.latitude, LOC.latitude);
  ad._setUpstream(true); ad._emitLocation(a.id, fix({ latitude: 22.585, at: new Date(Date.now() + 90_000).toISOString() }));   // ~600 m, 90 s later: plausible
  await s.waitFor(() => loc(c.events).length);
  assert.equal(loc(c.events)[0].latitude, 22.585);
});

test("stale location is flagged (age > threshold) instead of being shown as live", async (t) => {
  const s = await serve({ staleSeconds: 90 }); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 4); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  s.adapters["demo-spice"]._setRiderLocation(a.id, fix({ at: new Date(Date.now() - 5 * 60_000).toISOString() }));
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  const snap = (await s.waitFor(() => c.events.find(([n]) => n === "snapshot")))[1];
  assert.equal(snap.view.rider.location.stale, true); assert.ok(snap.view.rider.location.ageSeconds >= 299); assert.equal(snap.staleSeconds, 90);
  s.adapters["demo-spice"]._emitLocation(a.id, fix());
  await s.waitFor(() => loc(c.events).length);
  assert.equal(loc(c.events)[0].stale, false);
});

test("delivery completion terminates tracking: ended, upstream released, later fixes go nowhere", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 4); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const ad = s.adapters["demo-spice"];
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => s.tracking.relays.size === 1);
  ad._emitLocation(a.id, fix()); await s.waitFor(() => loc(c.events).length);
  advance(s, "demo-spice", a.id, 1);                                  // DELIVERED
  const ended = await s.waitFor(() => c.events.find(([n]) => n === "ended"));
  assert.equal(ended[1].status, "DELIVERED");
  await s.waitFor(() => s.tracking.relays.size === 0);
  assert.equal(ad._listeners(), 0, "the upstream subscription is closed");
  const before = loc(c.events).length;
  ad._emitLocation(a.id, fix({ latitude: 22.6 }));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(loc(c.events).length, before);
  const final = c.events.filter(([n]) => n === "snapshot").at(-1)[1].view; assert.equal(final.rider, null, "no rider position after delivery");
  await s.waitFor(() => !c.socket.connected);
  // reconnecting after the end: immediately ended, no relay
  const again = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  assert.ok(await s.waitFor(() => again.events.find(([n]) => n === "ended")));
  assert.equal(s.tracking.relays.size, 0);
});

test("cancellation also ends tracking", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const c = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => s.tracking.relays.size === 1);
  s.adapters["demo-spice"]._cancel(a.id);
  const ended = await s.waitFor(() => c.events.find(([n]) => n === "ended"));
  assert.equal(ended[1].status, "CANCELLED"); await s.waitFor(() => s.tracking.relays.size === 0);
});

test("relay is shared per delivery and released when the last customer leaves", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s);
  advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  const x = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken }), y = await s.track({ slug: "demo-spice", orderId: a.id, guestToken: a.guestToken });
  await s.waitFor(() => s.tracking.relays.size === 1);
  assert.equal(s.adapters["demo-spice"]._listeners(), 1);
  x.socket.close(); await new Promise((r) => setTimeout(r, 100)); assert.equal(s.tracking.relays.size, 1);
  y.socket.close(); await s.waitFor(() => s.tracking.relays.size === 0); assert.equal(s.adapters["demo-spice"]._listeners(), 0);
});

// ── Routes API ───────────────────────────────────────────────────────────────
test("route API: authorized, real Routes API call with the SERVER key, cached; never fabricated", async (t) => {
  const calls = [];
  const routeFetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ routes: [{ duration: "420s", distanceMeters: 1850, polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC" } }] }), { status: 200 }); };
  const s = await serve({ envVars: { GOOGLE_MAPS_SERVER_API_KEY: "TEST-SERVER-KEY" }, routeFetch }); t.after(s.close);
  const a = await order(s); const H = { "x-guest-order-token": a.guestToken }, P = `/api/r/demo-spice/delivery/orders/${a.id}/route`;
  assert.equal((await s.call(P)).status, 401);                                                    // no credential
  assert.equal((await s.call(P, { headers: { "x-guest-order-token": "wrong" } })).status, 404);   // not their order
  assert.equal((await s.call(P, { headers: H })).body.reason, "RIDER_NOT_ASSIGNED");
  advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "Ravi", phone: "" });
  assert.equal((await s.call(P, { headers: H })).body.reason, "NO_RIDER_LOCATION");
  assert.equal(calls.length, 0, "no paid call without a real rider position");
  s.adapters["demo-spice"]._setRiderLocation(a.id, fix());
  const r = (await s.call(P, { headers: H })).body;
  assert.deepEqual([r.available, r.durationSec, r.distanceMeters, r.polyline], [true, 420, 1850, "_p~iF~ps|U_ulLnnqC"]);
  assert.equal(calls[0].init.headers["X-Goog-Api-Key"], "TEST-SERVER-KEY"); assert.equal(JSON.parse(calls[0].init.body).travelMode, "TWO_WHEELER");
  await s.call(P, { headers: H }); assert.equal(calls.length, 1, "nearby repeat requests are served from cache");
  assert.ok(!JSON.stringify(await s.call("/api/restaurants")).includes("TEST-SERVER-KEY"));
  advance(s, "demo-spice", a.id, 2);
  assert.equal((await s.call(P, { headers: H })).body.reason, "DELIVERY_ENDED");
});
test("route API: no key / Google failure -> available:false with a reason", async (t) => {
  const s = await serve(); t.after(s.close);
  const a = await order(s); advance(s, "demo-spice", a.id, 3); s.adapters["demo-spice"]._assignRider(a.id, { name: "R", phone: "" }); s.adapters["demo-spice"]._setRiderLocation(a.id, fix());
  assert.equal((await s.call(`/api/r/demo-spice/delivery/orders/${a.id}/route`, { headers: { "x-guest-order-token": a.guestToken } })).body.reason, "ROUTES_NOT_CONFIGURED");
  const bad = await serve({ envVars: { GOOGLE_MAPS_SERVER_API_KEY: "K" }, routeFetch: async () => new Response("{}", { status: 403 }) }); t.after(bad.close);
  const b = await order(bad); advance(bad, "demo-spice", b.id, 3); bad.adapters["demo-spice"]._assignRider(b.id, { name: "R", phone: "" }); bad.adapters["demo-spice"]._setRiderLocation(b.id, fix());
  const r = (await bad.call(`/api/r/demo-spice/delivery/orders/${b.id}/route`, { headers: { "x-guest-order-token": b.guestToken } })).body;
  assert.deepEqual([r.available, r.reason], [false, "ROUTES_API_ERROR"]);
});

// ── The real zenos adapter over a real WebSocket, against a fake restaurant backend ────────────────
test("zenos adapter: subscribes to the restaurant's tracking room with the signed token, relays GPS, survives a reconnect", async (t) => {
  const TOKEN = "a".repeat(24) + ".0." + "B".repeat(32), ORDER = "b".repeat(24);
  let riderLoc = { latitude: 23.4, longitude: 87.54, heading: 10, at: new Date().toISOString() }, status = "PICKED_UP";
  const joins = [];
  const view = () => ({ jobId: "a".repeat(24), orderId: ORDER, orderNo: "KH-1", status, label: status, orderStatus: "READY", trackingToken: TOKEN, otp: "1234",
    restaurant: { name: "KH", latitude: 23.406, longitude: 87.547, phone: "033" }, destination: { latitude: 23.41, longitude: 87.55 }, rider: { name: "Ravi", phone: "9000000011", location: status === "DELIVERED" ? null : riderLoc } });
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === `/api/delivery/orders/${ORDER}`) { if (req.headers.authorization !== "Bearer owner-jwt") { res.statusCode = 403; return res.end('{"message":"Not authorized to view this delivery"}'); } return res.end(JSON.stringify(view())); }
    if (req.url.startsWith("/api/delivery/track/")) return res.end(JSON.stringify((({ otp, trackingToken, ...v }) => v)(view())));
    res.statusCode = 404; res.end("{}");
  });
  const fake = new IoServer(server, { serveClient: false });
  fake.on("connection", (sock) => sock.on("join-tracking", ({ token }, ack) => { joins.push(token); if (token === TOKEN) { sock.join("room"); ack({ ok: true }); } else ack({ ok: false }); }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => fake.close());
  const entries = [{ id: "kh", slug: "kh", name: "KH", adapter: "zenos", apiUrlEnv: "KH_URL", capabilities: {} }];
  const s = await serve({ entries, envVars: { KH_URL: `http://127.0.0.1:${server.address().port}/api` }, adapterFactory: (r, o) => createAdapterFor(r, o) }); t.after(s.close);

  await assert.rejects(s.track({ slug: "kh", orderId: ORDER, token: "not-the-owner" }), { code: "UNAUTHORIZED" });     // restaurant says 403
  const c = await s.track({ slug: "kh", orderId: ORDER, token: "owner-jwt" });
  const snap = (await s.waitFor(() => c.events.find(([n]) => n === "snapshot")))[1].view;
  assert.equal(snap.rider.name, "Ravi"); assert.equal(snap.rider.phone, "9000000011"); assert.ok(!JSON.stringify(snap).includes("1234"), "hand-over OTP never travels on the tracking channel");
  await s.waitFor(() => c.events.some(([n, p]) => n === "upstream" && p.live === true));
  assert.deepEqual(joins, [TOKEN], "joined the restaurant's room with the signed token (not the customer's JWT)");
  fake.to("room").emit("delivery:location_updated", { jobId: "a".repeat(24), location: { latitude: 23.4055, longitude: 87.5471, heading: 5, at: new Date(Date.now() + 50_000).toISOString() } });
  await s.waitFor(() => loc(c.events).length);
  assert.equal(loc(c.events)[0].latitude, 23.4055);
  // restaurant backend drops the websocket -> customer is told; adapter auto-reconnects and re-joins
  for (const sock of await fake.fetchSockets()) sock.disconnect(true);
  await s.waitFor(() => c.events.some(([n, p]) => n === "upstream" && p.live === false));
  await s.waitFor(() => joins.length >= 2, 6000);
  assert.equal(joins.length >= 2, true, "re-joined after reconnect");
  await s.waitFor(() => c.events.filter(([n, p]) => n === "upstream" && p.live === true).length >= 2, 6000);
  fake.to("room").emit("delivery:location_updated", { jobId: "a".repeat(24), location: { latitude: 23.4058, longitude: 87.5473, at: new Date(Date.now() + 100_000).toISOString() } });
  await s.waitFor(() => loc(c.events).length >= 2);
  assert.equal(loc(c.events)[1].latitude, 23.4058);
  status = "DELIVERED"; fake.to("room").emit("delivery:status_updated", { orderId: ORDER });
  assert.equal((await s.waitFor(() => c.events.find(([n]) => n === "ended")))[1].status, "DELIVERED");
});
