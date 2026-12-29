// Live rider tracking, end to end, through the REAL Hotel KHOAI backend code (isolated sandbox, tools/khoai-sandbox/start.ps1):
//   rider phone GPS --POST /delivery/me/locations--> restaurant backend --socket.io--> ezRunner Tracking Service --socket.io--> customer
// Coordinates here are MOCKED test values (automated test only). Starts its OWN ezRunner instance (port 5101) forced to the local sandbox.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { io } = createRequire(path.join(ROOT, "backend", "package.json"))("socket.io-client");
import { startEz, SANDBOX, EZ as EZ_BASE } from "./lib/ezInstance.mjs";
const EZ = EZ_BASE;
await startEz(); // private ezRunner instance, forced to the sandbox
const log = fs.readFileSync(path.join(ROOT, ".sandbox", "khoai.log"), "utf8");
const jwt = (l) => new RegExp(`${l}\\s+(eyJ[\\w.-]+)`).exec(log)?.[1];
const CUSTOMER = jwt("Customer JWT"), ADMIN = jwt("Admin JWT");

let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${!c && x ? "  -> " + x : ""}`); return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(25); } return null; };
const req = async (base, p, { method = "GET", body, token, headers = {} } = {}) => { const r = await fetch(base + p, { method, headers: { ...(body && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: body && JSON.stringify(body) }); const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { /* */ } return { status: r.status, body: d }; };
const sb = (p, o) => req(SANDBOX, p, o), K = (p, o) => req(EZ + "/api/r/hotel-khoai", p, o);
const connect = (auth) => new Promise((resolve) => {
  const socket = io(`${EZ}/tracking`, { auth, transports: ["websocket"], reconnection: false, forceNew: true }); const ev = [];
  for (const n of ["snapshot", "location", "upstream", "ended"]) socket.on(n, (p) => ev.push([n, p]));
  socket.on("connect", () => resolve({ ok: true, socket, ev })); socket.on("connect_error", (e) => resolve({ ok: false, code: e.data?.code || e.message, socket }));
});
const locs = (ev) => ev.filter(([n]) => n === "location").map(([, p]) => p.location);
const sockets = [];

await sb("/admin/restaurant/profile", { method: "PUT", token: ADMIN, body: { openingTime: "00:00", closingTime: "23:59", avgDeliveryTime: 30, minOrderAmount: 100 } }); // sandbox DB only
// ── setup: a real sandbox order, confirmed + READY, with a rider assigned ──
const menu = (await sb("/menu")).body, thali = menu.find((m) => m.name === "Veg Thali");
const A = { name: "Test Customer", phone: "9000000099", house: "12B", street: "Park Street", area: "Park Street", city: "Kolkata", state: "West Bengal", pincode: "700016", lat: 22.56, lng: 88.35 };
const placed = await K("/orders", { method: "POST", token: CUSTOMER, body: { items: [{ menuItemId: thali._id, qty: 2 }], address: A, paymentMethod: "Cash", idempotencyKey: "trk-" + Math.random().toString(36).slice(2, 12) } });
const id = placed.body?._id; if (!id) { console.error("order not placed", JSON.stringify(placed.body)); process.exit(1); }
await sb(`/orders/${id}/confirm`, { method: "PATCH", token: ADMIN });
for (const status of ["PREPARING", "READY"]) await sb(`/admin/orders/${id}/status`, { method: "PUT", token: ADMIN, body: { status } });
const so = await sb("/auth/employee/send-otp", { method: "POST", body: { phone: "9000000011" } });
const RIDER = (await sb("/auth/employee/verify-otp", { method: "POST", body: { phone: "9000000011", otp: so.body?.otp } })).body?.token;
await sb("/delivery/me/online", { method: "POST", token: RIDER, body: { online: true } });

console.log("== A. Before a rider is assigned ==");
const pre = await connect({ slug: "hotel-khoai", orderId: id, token: CUSTOMER }); sockets.push(pre.socket);
ok("customer tracking socket connects for their own order", pre.ok, pre.code);
const s0 = (await wait(() => pre.ev.find(([n]) => n === "snapshot")))?.[1].view;
ok("snapshot: delivery searching, NO rider, NO location (nothing simulated)", s0 && s0.rider === null && ["SEARCHING", undefined].includes(s0.status) && locs(pre.ev).length === 0, JSON.stringify(s0)?.slice(0, 200));
ok("snapshot carries restaurant + customer pins for the map", s0?.restaurant?.latitude === 22.5526 && s0?.destination?.latitude === 22.56, JSON.stringify([s0?.restaurant, s0?.destination]));
ok("no OTP / tracking token on the channel", !/otp|trackingToken|\.0\./i.test(JSON.stringify(pre.ev)));

console.log("\n== B. Security: who can listen / who can report ==");
const none = await connect({ slug: "hotel-khoai", orderId: id }); ok("no credential -> refused", !none.ok && none.code === "UNAUTHORIZED", none.code);
const wrongOrder = await connect({ slug: "hotel-khoai", orderId: "f".repeat(24), token: CUSTOMER }); ok("someone else's / unknown order -> refused", !wrongOrder.ok, wrongOrder.code);
const asRider = await connect({ slug: "hotel-khoai", orderId: id, token: RIDER }); ok("a different authenticated user (the rider) cannot join the CUSTOMER's channel", !asRider.ok && asRider.code === "UNAUTHORIZED", asRider.code);
const badSlug = await connect({ slug: "demo-spice", orderId: id, token: CUSTOMER }); ok("same ids at another restaurant -> refused", !badSlug.ok, badSlug.code);
const noAuthLoc = await sb("/delivery/me/locations", { method: "POST", body: { points: [{ latitude: 22.56, longitude: 88.35, at: new Date().toISOString() }] } });
ok("rider location API without a token -> 401", noAuthLoc.status === 401, String(noAuthLoc.status));
const custLoc = await sb("/delivery/me/locations", { method: "POST", token: CUSTOMER, body: { points: [{ latitude: 22.56, longitude: 88.35, at: new Date().toISOString() }] } });
ok("a customer cannot submit rider locations (403)", custLoc.status === 403, `${custLoc.status} ${JSON.stringify(custLoc.body)}`);
const ezLoc = await req(EZ, "/api/r/hotel-khoai/delivery/me/locations", { method: "POST", token: CUSTOMER, body: { points: [] } });
ok("ezRunner exposes NO rider-location endpoint", ezLoc.status === 404, String(ezLoc.status));

console.log("\n== C. Rider assignment ==");
const offers = (await sb("/delivery/offers", { token: RIDER })).body; let jobId = (offers?.offers || offers || [])[0]?.jobId;
if (jobId) await sb(`/delivery/offers/${jobId}/accept`, { method: "POST", token: RIDER });
ok("rider accepts the job", Boolean(jobId));
const unassigned = await sb("/delivery/me/locations", { method: "POST", token: RIDER, body: { points: [] } });
const snapAssigned = (await wait(() => pre.ev.filter(([n]) => n === "snapshot").map(([, p]) => p.view).find((v) => v.rider), 25000)) || null;
ok("customer is told a rider was assigned (name, status ASSIGNED) without any location yet", snapAssigned?.status === "ASSIGNED" && snapAssigned.rider.name && snapAssigned.rider.location === null, JSON.stringify(snapAssigned?.rider));

console.log("\n== D. Live GPS (mock coordinates) ==");
const now = Date.now(), pt = (lat, lng, atMs, extra = {}) => ({ latitude: lat, longitude: lng, accuracy: 8, speed: 5, heading: 90, at: new Date(atMs).toISOString(), ...extra });
const post = (points) => sb("/delivery/me/locations", { method: "POST", token: RIDER, body: { points } });
const old = await post([pt(22.5530, 88.3530, now - 5 * 60_000)]);
ok("rider posts a valid (but 5-minute-old) fix: accepted, tracking=true", old.body?.accepted === 1 && old.body?.tracking === true, JSON.stringify(old.body));
const first = await wait(() => locs(pre.ev)[0]);
ok("customer receives that fix in real time, flagged STALE (not shown as live)", first && Math.abs(first.latitude - 22.553) < 1e-9 && first.stale === true && first.ageSeconds >= 290, JSON.stringify(first));
const live1 = await post([pt(22.5545, 88.3545, now - 20_000)]);
const l2 = await wait(() => locs(pre.ev).find((l) => Math.abs(l.latitude - 22.5545) < 1e-9));
ok("fresh fix relayed in real time, not stale", live1.body?.accepted === 1 && l2 && l2.stale === false, JSON.stringify(l2));
await post([pt(22.5560, 88.3560, now - 5000)]);
ok("next fix relayed (marker can glide between real fixes)", Boolean(await wait(() => locs(pre.ev).find((l) => Math.abs(l.latitude - 22.556) < 1e-9))));
const got = locs(pre.ev).length;
const bad = await post([pt(95, 88.35, now), pt(22.56, 200, now), { latitude: "abc", longitude: 88, at: new Date().toISOString() }, pt(22.56, 88.35, now + 3600_000)]);
await sleep(400);
ok("invalid coordinates / future timestamps are rejected by the restaurant backend and never reach the customer", (bad.body?.accepted || 0) === 0 && locs(pre.ev).length === got, JSON.stringify(bad.body));
const teleport = await post([pt(23.9, 89.9, now + 500)]);
await sleep(300);
ok("impossible jump: NOT relayed to the customer by ezRunner (known backend defect: it accepted it -> accepted=" + teleport.body?.accepted + ")", locs(pre.ev).length === got, JSON.stringify(teleport.body));
const peer = await connect({ slug: "hotel-khoai", orderId: id, token: CUSTOMER }); sockets.push(peer.socket);
const view1 = (await wait(() => peer.ev.find(([n]) => n === "snapshot")))?.[1].view;
ok("a second customer device joining now still gets the last PLAUSIBLE position + time (not the jump)", view1?.rider?.location && Math.abs(view1.rider.location.latitude - 22.556) < 1e-6 && view1.rider.location.at, JSON.stringify(view1?.rider));

console.log("\n== E. Reconnect / disconnected customer ==");
pre.socket.close(); await sleep(150);
await post([pt(22.5562, 88.3562, now + 2000)]);
const re = await connect({ slug: "hotel-khoai", orderId: id, token: CUSTOMER }); sockets.push(re.socket);
const rs = (await wait(() => re.ev.find(([n]) => n === "snapshot")))?.[1].view;
ok("after reconnecting, the customer immediately gets the latest known location + timestamp", rs?.rider?.location && Math.abs(rs.rider.location.latitude - 22.5562) < 1e-6 && rs.rider.location.at, JSON.stringify(rs?.rider));

console.log("\n== F. Completion ends tracking ==");
const step = (n, b) => sb(`/delivery/jobs/${jobId}/${n}`, { method: "POST", token: RIDER, body: b || {} });
await step("arrived-restaurant", { latitude: 22.5526, longitude: 88.3529 }); await step("picked-up", { latitude: 22.5526, longitude: 88.3529 });
const pv = await wait(() => re.ev.filter(([n]) => n === "snapshot").map(([, p]) => p.view).find((v) => v.status === "PICKED_UP"), 25000);
ok("customer sees PICKED_UP (out for delivery)", Boolean(pv));
await step("arrived-customer", { latitude: 22.56, longitude: 88.35 });
const otp = (await K(`/delivery/orders/${id}`, { token: CUSTOMER })).body.otp;
const done = await step("deliver", { otp, cashCollected: true, cashAmount: placed.body.total, latitude: 22.56, longitude: 88.35 });
ok("rider completes delivery with the customer's OTP", done.status === 200, JSON.stringify(done.body)?.slice(0, 140));
const ended = await wait(() => re.ev.find(([n]) => n === "ended"), 25000);
ok("customer channel receives ENDED (DELIVERED)", ended?.[1].status === "DELIVERED", JSON.stringify(ended));
ok("customer socket is closed by the server", Boolean(await wait(() => !re.socket.connected, 3000)));
const afterRiderPost = await post([pt(22.5570, 88.3570, Date.now() + 3000)]);
ok("after delivery the backend stops tracking the rider (tracking=false)", afterRiderPost.body?.tracking === false, JSON.stringify(afterRiderPost.body));
const late = await connect({ slug: "hotel-khoai", orderId: id, token: CUSTOMER }); sockets.push(late.socket);
await wait(() => late.ev.find(([n]) => n === "ended"), 5000);
ok("a new connection after delivery gets ENDED and no rider location", late.ev.some(([n]) => n === "ended") && locs(late.ev).length === 0 && !late.ev.some(([n, p]) => n === "snapshot" && p.view.rider));
const route = await K(`/delivery/orders/${id}/route`, { token: CUSTOMER });
ok("route API after delivery -> DELIVERY_ENDED (no paid call)", route.body?.available === false && route.body.reason === "DELIVERY_ENDED", JSON.stringify(route.body));

sockets.forEach((s) => s.close());
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
