import test from "node:test";
import assert from "node:assert/strict";
import { serve } from "./helpers.js";
import { createAdapterFor } from "../src/adapters/index.js";

const zen = (slug, env) => ({ id: slug, slug, name: slug, adapter: "zenos", apiUrlEnv: env, orderTypes: ["DINE_IN", "TAKEAWAY"], capabilities: {} });

// Fake upstream: records every URL + headers each restaurant's backend receives.
function fakeUpstreams() {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url: String(url), headers: init.headers, body: init.body });
    const u = new URL(url);
    const j = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (u.pathname.endsWith("/admin/restaurant/profile")) return j({ data: { restaurantName: u.host, upiId: "secret@upi", jwtSecret: "x", services: { takeAway: true } } });
    if (u.pathname.endsWith("/menu")) return j([{ _id: "m1", name: `item@${u.host}`, price: 10 }]);
    if (u.pathname.endsWith("/orders") && init.method === "POST") return j({ _id: "a".repeat(24), total: 10 });
    if (u.pathname.endsWith("/boom")) return j({ message: "db password is hunter2" }, 500);
    return j({ message: "x" }, 404);
  };
  return { seen, adapterFactory: (r, o) => createAdapterFor(r, { ...o, fetchImpl }) };
}
const two = () => ({ entries: [zen("rest-a", "A_URL"), zen("rest-b", "B_URL")], envVars: { A_URL: "https://a.example.com/api", B_URL: "https://b.example.com/api" } });

test("each restaurant's requests go ONLY to its own backend", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  const a = await s.call("/api/r/rest-a/menu"), b = await s.call("/api/r/rest-b/menu");
  assert.equal(a.body[0].name, "item@a.example.com"); assert.equal(b.body[0].name, "item@b.example.com");
  assert.ok(f.seen.filter((x) => x.url.includes("/menu")).every((x, i) => x.url.startsWith(i === 0 ? "https://a.example.com" : "https://b.example.com")));
});
test("client cannot redirect traffic: apiUrl/restaurant fields and Host/X-headers are ignored", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  await s.call("/api/r/rest-a/menu?apiUrl=https://evil.example.com&restaurant=rest-b", { headers: { "x-restaurant-slug": "rest-b", "x-forwarded-host": "evil.example.com" } });
  const hits = f.seen.filter((x) => x.url.includes("/menu"));
  assert.equal(hits.length, 1); assert.ok(hits[0].url.startsWith("https://a.example.com/api/menu"));
  assert.ok(!hits[0].url.includes("evil") && !("x-restaurant-slug" in hits[0].headers));
});
test("only authorization + guest-order-token are forwarded upstream", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  await s.call("/api/r/rest-a/menu", { headers: { authorization: "Bearer T", cookie: "sid=1", "x-guest-order-token": "G", "x-custom": "1" } });
  const h = f.seen.find((x) => x.url.includes("/menu")).headers;
  assert.equal(h.authorization, "Bearer T"); assert.equal(h["x-guest-order-token"], "G");
  assert.ok(!h.cookie && !h["x-custom"]);
});
test("profile is whitelisted: UPI id and other internals never reach the browser", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  const p = (await s.call("/api/r/rest-a/profile")).body.data;
  assert.equal(p.restaurantName, "a.example.com"); assert.ok(!("upiId" in p) && !("jwtSecret" in p));
});
test("upstream 5xx details are hidden; upstream failure is a 502, not a leak", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  const r = await s.call("/api/r/rest-a/menu/best-sellers"); // fake returns 404 for unknown paths → passes the (safe) message
  assert.equal(r.status, 404);
  const adapter = createAdapterFor({ ...two().entries[0], apiUrl: "https://a.example.com/api" }, { fetchImpl: async () => new Response(JSON.stringify({ message: "db password is hunter2" }), { status: 500 }) });
  await assert.rejects(adapter.getCategories(), (e) => e.status === 502 && !/hunter2/.test(e.message));
});
test("order id must be a valid id (no path injection upstream)", async (t) => {
  const f = fakeUpstreams(); const s = await serve({ ...two(), adapterFactory: f.adapterFactory }); t.after(s.close);
  assert.equal((await s.call("/api/r/rest-a/orders/..%2Fadmin%2Fusers", { headers: { authorization: "Bearer T" } })).status, 400);
  assert.equal(f.seen.filter((x) => x.url.includes("admin/users")).length, 0);
});
