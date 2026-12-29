import test from "node:test";
import assert from "node:assert/strict";
import { serve, IN_SPICE, IN_CAFE, FAR } from "./helpers.js";

const q = (a) => `lat=${a.lat}&lng=${a.lng}&pincode=${a.pincode}`;

test("lists restaurants without private fields", async (t) => {
  const s = await serve(); t.after(s.close);
  const all = await s.call("/api/restaurants");
  assert.equal(all.body.restaurants.length, 2);
  assert.ok(!/apiUrl|apiUrlEnv/.test(JSON.stringify(all.body)));
  assert.ok(all.body.restaurants.every((r) => r.delivery.deliveryFee === null && r.rating === null)); // never invented
});
test("delivery availability depends on the address (zone + PIN rules), not just proximity", async (t) => {
  const s = await serve(); t.after(s.close);
  const at = async (a, extra = "") => Object.fromEntries((await s.call(`/api/restaurants?${q(a)}${extra}`)).body.restaurants.map((r) => [r.slug, r.delivery.deliverable]));
  assert.deepEqual(await at(IN_SPICE), { "demo-spice": true, "demo-cafe": false }); // cafe is ~12 km from this point
  assert.deepEqual(await at(IN_CAFE), { "demo-cafe": true, "demo-spice": false }); // spice only serves PINs 700001/700016
  const far = await at(FAR); assert.ok(Object.values(far).every((v) => v === false));
  assert.deepEqual((await s.call(`/api/restaurants?${q(IN_SPICE)}&deliverable=true`)).body.restaurants.map((r) => r.slug), ["demo-spice"]);
  const noAddr = (await s.call("/api/restaurants")).body.restaurants;
  assert.ok(noAddr.every((r) => r.delivery.deliverable === null)); // unknown without an address — never assumed true
});
test("reasons are specific: wrong PIN, outside range", async (t) => {
  const s = await serve(); t.after(s.close);
  const d = async (a) => (await s.call(`/api/restaurants/demo-spice?${q(a)}`)).body.restaurant.delivery;
  assert.equal((await d({ ...IN_SPICE, pincode: "560001" })).code, "PINCODE_NOT_SERVED");
  assert.equal((await d(FAR)).code, "OUTSIDE_RANGE");
  assert.equal((await d({ pincode: "700001", lat: "", lng: "" })).code, "LOCATION_PIN_NEEDED");
});
test("search finds dishes and restaurants; filters and sorting work", async (t) => {
  const s = await serve(); t.after(s.close);
  const r = (await s.call(`/api/search?q=biryani&${q(IN_SPICE)}`)).body;
  assert.ok(r.dishes.length > 0 && r.dishes.every((d) => d.restaurant.slug === "demo-spice")); // cafe filtered out: can't deliver
  assert.deepEqual((await s.call("/api/restaurants?q=cappuccino")).body.restaurants.map((x) => x.slug), ["demo-cafe"]);
  assert.deepEqual((await s.call("/api/restaurants?sort=time")).body.restaurants.map((x) => x.slug), ["demo-cafe", "demo-spice"]); // 20 vs 35 min
  assert.deepEqual((await s.call("/api/restaurants?maxMinutes=25")).body.restaurants.map((x) => x.slug), ["demo-cafe"]);
  assert.equal((await s.call("/api/restaurants?category=nonexistent")).body.restaurants.length, 0);
});
test("home: categories, dishes and offers come only from restaurants that can deliver", async (t) => {
  const s = await serve(); t.after(s.close);
  const h = (await s.call(`/api/home?${q(IN_SPICE)}`)).body;
  assert.ok(h.dishes.every((d) => d.restaurant.slug === "demo-spice") || h.dishes.length === 0);
  assert.ok(h.offers.every((o) => o.discountPct > 0 && o.restaurant.slug === "demo-spice"));
  assert.ok(h.categories.some((c) => c.name === "Biryani") && !h.categories.some((c) => c.name === "Coffee"));
});
test("unreachable restaurant is unavailable with a generic reason; wrong-server URL is detected", async (t) => {
  const entries = [{ id: "down", slug: "down", name: "Down", adapter: "zenos", apiUrlEnv: "DOWN_URL" }, { id: "wrong", slug: "wrong", name: "Wrong", adapter: "zenos", apiUrlEnv: "WRONG_URL" }];
  const fetchImpl = async (url) => (String(url).includes("wrong.example") ? new Response(JSON.stringify({ message: "There is nothing at this address" }), { status: 404 }) : Promise.reject(new Error("ECONNREFUSED")));
  const { createAdapterFor } = await import("../src/adapters/index.js");
  const s = await serve({ entries, envVars: { DOWN_URL: "http://down.example/api", WRONG_URL: "http://wrong.example/api" }, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) }); t.after(s.close);
  const l = (await s.call("/api/restaurants")).body.restaurants;
  assert.ok(l.every((r) => r.availability === "unavailable" && r.delivery.deliverable === false));
  assert.equal(l.find((r) => r.slug === "wrong").unavailableReason, "Temporarily unavailable");
  assert.ok(!JSON.stringify(l).includes("example"));
});
test("unknown / malformed slugs are 404, never another restaurant", async (t) => {
  const s = await serve(); t.after(s.close);
  for (const slug of ["nope", "..%2Fdemo-spice", "DEMO-SPICE", "demo-spice%00"]) assert.equal((await s.call(`/api/r/${slug}/menu`)).status, 404, slug);
  assert.equal((await s.call("/api/restaurants/ghost")).status, 404);
});
