import { createApp } from "../src/app.js";
import { buildRegistry } from "../src/registry.js";
import { loadEnv } from "../src/env.js";
import { createAdapterFor } from "../src/adapters/index.js";
import http from "node:http";
import { attachTracking } from "../src/tracking/socket.js";
import { io as ioc } from "socket.io-client";

export const envOf = (extra = {}) => loadEnv({ NODE_ENV: "development", ...extra });
export const mockEntries = () => [
  { id: "demo-spice", slug: "demo-spice", name: "Demo Spice Route", adapter: "mock", cuisines: ["Biryani"], city: "Kolkata", capabilities: { guestOrdering: true }, delivery: { pincodes: ["700001", "700016"] }, mock: true },
  { id: "demo-cafe", slug: "demo-cafe", name: "Demo Brew Cafe", adapter: "mock", cuisines: ["Cafe"], city: "Howrah", capabilities: { guestOrdering: true, onlinePayment: true }, mock: true },
];
export const IN_SPICE = { lat: 22.58, lng: 88.37, pincode: "700001" };
export const IN_CAFE = { lat: 22.6, lng: 88.27, pincode: "711101" };
export const FAR = { lat: 23.5, lng: 88.4, pincode: "700001" };
export const addr = (pin, over = {}) => ({ name: "Asha Roy", phone: "9876543210", house: "12B", street: "Park St", area: "Central", landmark: "Blue gate", city: "Kolkata", state: "West Bengal", pincode: pin.pincode, lat: pin.lat, lng: pin.lng, ...over });

export async function serve({ entries = mockEntries(), envVars = {}, adapterFactory, clock, routeFetch, pollMs = 60, staleSeconds = 90 } = {}) {
  const env = envOf(envVars);
  const registry = buildRegistry(env, { entries });
  const adapters = {};
  const factory = adapterFactory || ((r, o) => (adapters[r.slug] = createAdapterFor(r, { ...o, stepSeconds: 0 })));
  const app = createApp({ env, registry, adapterFactory: factory, now: clock, routeFetch });
  const server = http.createServer(app);
  const tracking = attachTracking(server, { env, registry, adapterFor: app.locals.adapterFor, now: clock || Date.now, pollMs, staleSeconds });
  await new Promise((res) => server.listen(0, "127.0.0.1", res));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = "GET", body, headers = {} } = {}) => {
    const r = await fetch(base + path, { method, headers: { ...(body && { "content-type": "application/json" }), ...headers }, body: body && JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  const sockets = [];
  /** A customer's tracking socket. Resolves with { socket, events } once connected, or rejects with the server's error code. */
  const track = (auth) => new Promise((resolve, reject) => {
    const socket = ioc(`${base}/tracking`, { auth, transports: ["websocket"], reconnection: false, forceNew: true });
    sockets.push(socket);
    const events = [];
    for (const n of ["snapshot", "location", "upstream", "ended"]) socket.on(n, (p) => events.push([n, p]));
    socket.on("connect", () => resolve({ socket, events }));
    socket.on("connect_error", (e) => reject(Object.assign(new Error(e.message), { code: e.data?.code || e.message })));
  });
  const waitFor = async (fn, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); } return null; };
  return { call, adapters, registry, track, waitFor, base, tracking, close: async () => { sockets.forEach((x) => x.close()); await tracking.close(); } };
}
