// End-to-end test of the Hotel KHOAI integration against the ISOLATED SANDBOX backend (tools/khoai-sandbox/start.ps1).
//   node tests/khoai-sandbox.e2e.mjs
// SAFETY: starts its OWN ezRunner instance (port 5101) forced to the throwaway sandbox (http://localhost:5001/api); .env is never used. It places only
// sandbox orders: no real customer, no real money, no SMS/push (those are blanked in the sandbox).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
import { startEz, EZ as EZ_BASE } from "./lib/ezInstance.mjs";
const SANDBOX = "http://localhost:5001/api";
const EZ = EZ_BASE + "/api";
await startEz(); // private ezRunner instance, forced to the sandbox
const log = fs.readFileSync(path.join(ROOT, ".sandbox", "khoai.log"), "utf8");
const jwt = (label) => new RegExp(`${label}\\s+(eyJ[\\w.-]+)`).exec(log)?.[1];
const CUSTOMER = jwt("Customer JWT"), ADMIN = jwt("Admin JWT");
if (!CUSTOMER || !ADMIN) { console.error("Sandbox tokens not found in .sandbox/khoai.log — is the sandbox running?"); process.exit(2); }

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); return cond; };
const j = async (base, p, { method = "GET", body, token, headers = {} } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(body && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }), ...headers }, body: body && JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { /* */ }
  return { status: r.status, body: d };
};
const sb = (p, o) => j(SANDBOX, p, o), ez = (p, o) => j(EZ, p, o), K = (p, o) => ez(`/r/hotel-khoai${p}`, o);
const key = () => "e2e-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Test addresses around the sandbox restaurant (Park Street, Kolkata: 22.5526, 88.3529; range 6 km).
const A = (over = {}) => ({ name: "Test Customer", phone: "9000000099", house: "12B", street: "Park Street", area: "Park Street", landmark: "Near the crossing", city: "Kolkata", state: "West Bengal", pincode: "700016", instructions: "Ring the bell", lat: 22.56, lng: 88.35, ...over });

console.log("== 0. Sandbox arrangement (sandbox DB only) ==");
const prof = await sb("/admin/restaurant/profile", { method: "PUT", token: ADMIN, body: { openingTime: "00:00", closingTime: "23:59", avgDeliveryTime: 30, minOrderAmount: 100 } });
ok("sandbox profile: open 24h, min order 100", prof.status === 200, JSON.stringify(prof.body)?.slice(0, 150));

console.log("\n== 1. Restaurant health ==");
const h = await sb("/health");
ok("sandbox backend /api/health on :5001 (Zen OS shape)", h.status === 200 && h.body?.mode === "single-restaurant", JSON.stringify(h.body));
ok("ezRunner API healthy", (await ez("/health")).body?.ok === true);

console.log("\n== 2. Discovery + delivery availability ==");
const inside = (await ez(`/restaurants?lat=22.56&lng=88.35&pincode=700016`)).body.restaurants.find((r) => r.slug === "hotel-khoai");
ok("Hotel KHOAI listed and available", inside?.availability === "available");
ok("deliverable inside the 6 km zone", inside?.delivery.deliverable === true && inside.delivery.acceptingOrders === true, JSON.stringify(inside?.delivery));
ok("fee shown as Rs 25/km x measured distance", inside?.delivery.feePerKm === 25 && inside.delivery.deliveryFee === Math.round(25 * inside.delivery.distanceKm), JSON.stringify([inside?.delivery.feePerKm, inside?.delivery.distanceKm, inside?.delivery.deliveryFee]));
const far = (await ez(`/restaurants/hotel-khoai?lat=23.5&lng=88.4&pincode=700016`)).body.restaurant.delivery;
ok("outside zone -> OUTSIDE_RANGE", far.deliverable === false && far.code === "OUTSIDE_RANGE", far.code);
const nopin = (await ez(`/restaurants/hotel-khoai?pincode=700016`)).body.restaurant.delivery;
ok("no GPS pin -> unknown (never assumed deliverable)", nopin.deliverable === null && nopin.code === "LOCATION_PIN_NEEDED", nopin.code);
ok("restaurant search by dish", (await ez("/search?q=momo&lat=22.56&lng=88.35&pincode=700016")).body.dishes.some((d) => d.restaurant.slug === "hotel-khoai"));

console.log("\n== 3. Menu ==");
const menu = (await K("/menu")).body;
ok("menu loads through ezRunner (3 sandbox dishes)", Array.isArray(menu) && menu.length === 3, `got ${menu?.length}`);
ok("menu matches the restaurant backend directly", JSON.stringify(menu.map((m) => m._id).sort()) === JSON.stringify((await sb("/menu")).body.map((m) => m._id).sort()));
const thali = menu.find((m) => m.name === "Veg Thali"), chai = menu.find((m) => m.name === "Masala Chai");
ok("categories + structure load", (await K("/menu/categories")).status === 200 && (await K("/menu/structure")).status === 200);

console.log("\n== 4. Address validation ==");
const place = (items, address, extra = {}, token = CUSTOMER) => K("/orders", { method: "POST", token, body: { items, address, paymentMethod: "Cash", idempotencyKey: key(), ...extra } });
const line = (m, qty = 1) => ({ menuItemId: m._id, qty });
for (const [label, over, code] of [["bad phone", { phone: "123" }, "BAD_PHONE"], ["bad PIN", { pincode: "70001" }, "BAD_PINCODE"], ["missing house", { house: "" }, "BAD_ADDRESS"], ["no pin location", { lat: undefined, lng: undefined }, "LOCATION_PIN_REQUIRED"]]) {
  const r = await place([line(thali)], A(over)); ok(`invalid address (${label}) -> ${code}`, r.status === 400 && r.body.code === code, JSON.stringify(r.body));
}
const outR = await place([line(thali)], A({ lat: 23.5, lng: 88.4 })); ok("address outside zone refused (403)", outR.status === 403 && outR.body.code === "OUTSIDE_RANGE", JSON.stringify(outR.body));

console.log("\n== 5. Cart / quote / minimum order / payment methods ==");
const q = (await K("/orders/quote", { method: "POST", body: { items: [line(thali, 2)], address: A() } })).body;
ok("server quote: subtotal 440 for 2 x Veg Thali", q.subtotal === 440, JSON.stringify([q.subtotal, q.total]));
ok("payable = restaurant total + delivery fee (server-side)", q.payableTotal === Math.round((q.total + q.deliveryFee) * 100) / 100 && q.deliveryFee > 0, JSON.stringify([q.total, q.deliveryFee, q.payableTotal]));
const small = await place([line(chai)], A()); ok("below minimum order (Rs 100) -> MIN_ORDER", small.status === 400 && small.body.code === "MIN_ORDER", JSON.stringify(small.body));
const qs = (await K("/orders/quote", { method: "POST", body: { items: [line(chai)], address: A() } })).body;
ok("quote reports the shortfall", qs.delivery.minOrderShortfall === 60, String(qs.delivery.minOrderShortfall));
const dc = (await K("/delivery/check", { method: "POST", body: { address: A() } })).body;
ok("payment methods from the restaurant profile = Cash only (PhonePe not configured in sandbox)", JSON.stringify(dc.paymentMethods) === '["Cash"]', JSON.stringify(dc.paymentMethods));
const onl = await place([line(thali, 2)], A(), { paymentMethod: "Online" }); ok("Online refused when the restaurant doesn't offer it", onl.status === 400 && onl.body.code === "PAYMENT_METHOD_NOT_ALLOWED", JSON.stringify(onl.body));
for (const t of ["DINE_IN", "TAKEAWAY"]) { const r = await place([line(thali, 2)], A(), { orderType: t }); ok(`${t} refused`, r.status === 400 && r.body.code === "ORDER_TYPE_UNSUPPORTED"); }

console.log("\n== 6. Checkout: order creation (sandbox) ==");
const idem = key();
const o1 = await place([line(thali, 2)], A(), { idempotencyKey: idem });
ok("COD order created (201)", o1.status === 201 && o1.body?._id, JSON.stringify(o1.body)?.slice(0, 200));
const o2 = await place([line(thali, 2)], A(), { idempotencyKey: idem });
ok("duplicate submit returns the SAME order", o2.body?._id === o1.body?._id);
const id = o1.body?._id;
const direct = await sb(`/orders/${id}`, { token: CUSTOMER });
ok("order reached the Hotel KHOAI backend (read directly from :5001)", direct.status === 200 && direct.body.total === o1.body.total && direct.body.orderType === "ONLINE", JSON.stringify(direct.body)?.slice(0, 160));
ok("delivery address stored on the order", direct.body?.deliveryAddress?.contactPhone === "9000000099" && /12B/.test(direct.body.deliveryAddress.address) && direct.body.deliveryAddress.latitude === 22.56, JSON.stringify(direct.body?.deliveryAddress));
ok("delivery fee written into the order notes for the restaurant", /delivery fee Rs \d+ \(Rs 25\/km x [\d.]+ km\)/.test(direct.body?.notes || ""), direct.body?.notes);
ok("status starts PENDING_CONFIRMATION, payment pending", direct.body?.status === "PENDING_CONFIRMATION" && direct.body.paymentStatus === "PENDING_VERIFICATION");
const sbCount = (await sb("/orders/my", { token: CUSTOMER })).body.length; ok("exactly one order exists for the customer", sbCount === 1, String(sbCount));
ok("unauthenticated read of the order is refused by ezRunner (401)", (await K(`/orders/${id}`)).status === 401);
ok("a different token cannot read it", (await K(`/orders/${id}`, { headers: { "x-guest-order-token": "wrong" } })).status >= 400);

console.log("\n== 7. Tracking: restaurant + delivery status flow ==");
const view = async () => ({ o: (await K(`/orders/${id}`, { token: CUSTOMER })).body, d: (await K(`/delivery/orders/${id}`, { token: CUSTOMER })).body });
let v = await view(); ok("ezRunner shows PENDING_CONFIRMATION; no delivery job yet", v.o.status === "PENDING_CONFIRMATION" && v.d.status === "PENDING", `${v.o.status}/${v.d.status}`);
const conf = await sb(`/orders/${id}/confirm`, { method: "PATCH", token: ADMIN }); ok("restaurant (admin) confirms the order", conf.status === 200, JSON.stringify(conf.body)?.slice(0, 150));
await sleep(500); v = await view(); ok("ezRunner shows CONFIRMED and a delivery job searching for a rider", v.o.status === "CONFIRMED" && v.d.status === "SEARCHING", `${v.o.status}/${v.d.status}`);
const st = async (status) => sb(`/admin/orders/${id}/status`, { method: "PUT", token: ADMIN, body: { status } });
let s = await st("PREPARING"); ok("kitchen: PREPARING", s.status === 200, JSON.stringify(s.body)?.slice(0, 150));
s = await st("READY"); ok("kitchen: READY", s.status === 200, JSON.stringify(s.body)?.slice(0, 150));
v = await view(); ok("ezRunner shows READY (stage: ready for delivery)", v.o.status === "READY", v.o.status);
// Rider (sandbox seeded rider 9000000011; OTP is echoed by the sandbox, no SMS)
const so = await sb("/auth/employee/send-otp", { method: "POST", body: { phone: "9000000011" } });
const rv = await sb("/auth/employee/verify-otp", { method: "POST", body: { phone: "9000000011", otp: so.body?.otp } });
const RIDER = rv.body?.token; ok("rider logs in (sandbox console OTP)", Boolean(RIDER), JSON.stringify(so.body)?.slice(0, 120) + JSON.stringify(rv.body)?.slice(0, 120));
if (RIDER) {
  await sb("/delivery/me/online", { method: "POST", token: RIDER, body: { online: true } });
  await sb("/delivery/me/heartbeat", { method: "POST", token: RIDER, body: {} });
  await sb(`/delivery/admin/jobs`, { token: ADMIN });
  let offers = (await sb("/delivery/offers", { token: RIDER })).body;
  let jobId = (offers?.offers || offers || [])[0]?.jobId;
  if (!jobId) { const jobs = (await sb("/delivery/admin/jobs", { token: ADMIN })).body?.jobs || []; const job = jobs.find((x) => String(x.order) === id || String(x.orderId) === id); if (job) { const prof2 = (await sb("/delivery/me", { token: RIDER })).body; const a = await sb(`/delivery/admin/jobs/${job._id || job.id}/assign`, { method: "POST", token: ADMIN, body: { partnerId: prof2?.partner?._id || prof2?._id || prof2?.id } }); jobId = a.status === 200 ? (job._id || job.id) : null; } }
  else { const acc = await sb(`/delivery/offers/${jobId}/accept`, { method: "POST", token: RIDER }); if (acc.status !== 200) jobId = null; }
  ok("a rider is assigned to the delivery job", Boolean(jobId));
  if (jobId) {
    v = await view(); ok("ezRunner delivery status = ASSIGNED, rider name visible, hand-over code visible to the owner", v.d.status === "ASSIGNED" && v.d.rider?.name && /^\d{4}$/.test(v.d.otp || ""), JSON.stringify(v.d)?.slice(0, 220));
    const step = (n, body) => sb(`/delivery/jobs/${jobId}/${n}`, { method: "POST", token: RIDER, body: body || {} });
    let r = await step("arrived-restaurant", { latitude: 22.5526, longitude: 88.3529 }); ok("rider arrives at restaurant", r.status === 200, JSON.stringify(r.body)?.slice(0, 120));
    r = await step("picked-up", { latitude: 22.5526, longitude: 88.3529 }); ok("rider picks up", r.status === 200, JSON.stringify(r.body)?.slice(0, 120));
    v = await view(); ok("ezRunner shows OUT FOR DELIVERY (delivery PICKED_UP)", v.d.status === "PICKED_UP", v.d.status);
    r = await step("arrived-customer", { latitude: 22.56, longitude: 88.35 }); ok("rider arrives at customer", r.status === 200, JSON.stringify(r.body)?.slice(0, 120));
    const code = (await view()).d.otp;
    r = await step("deliver", { otp: code, cashCollected: true, cashAmount: o1.body.total, latitude: 22.56, longitude: 88.35 }); ok("hand-over with the customer's OTP -> DELIVERED", r.status === 200, JSON.stringify(r.body)?.slice(0, 200));
    await sleep(400); v = await view(); ok("ezRunner shows DELIVERED (order + delivery)", v.o.status === "DELIVERED" && v.d.status === "DELIVERED", `${v.o.status}/${v.d.status}`);
  }
}

console.log("\n== 8. Isolation / failure modes ==");
ok("invalid restaurant id -> 404", (await ez("/r/not-a-restaurant/menu")).status === 404);
ok("malformed order id rejected before reaching the backend", (await K("/orders/..%2Fadmin", { token: CUSTOMER })).status === 400);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
