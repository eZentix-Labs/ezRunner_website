import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { connectTracking } from "../src/lib/trackingClient.js";

class FakeSocket extends EventEmitter {
  constructor() { super(); this.connected = false; this.closed = false; this.connectCalls = 0; }
  connect() { this.connectCalls++; this.connected = true; this.emit("connect"); }
  close() { this.closed = true; this.connected = false; }
}
const setup = () => { const sock = new FakeSocket(); const states = [], got = { snap: [], loc: [], up: [], ended: [] }; let opts;
  const c = connectTracking({ url: "http://x", auth: { slug: "s", orderId: "o", token: "t" }, ioImpl: (url, o) => { opts = { url, ...o }; return sock; }, onState: (s) => states.push(s), onSnapshot: (p) => got.snap.push(p), onLocation: (p) => got.loc.push(p), onUpstream: (p) => got.up.push(p), onEnded: (p) => got.ended.push(p) });
  return { sock, states, got, c, opts }; };

test("connects to the /tracking namespace with the customer's own credentials, reconnection on", () => {
  const { opts, states } = setup();
  assert.equal(opts.url, "http://x/tracking"); assert.deepEqual(opts.auth, { slug: "s", orderId: "o", token: "t" }); assert.equal(opts.reconnection, true); assert.deepEqual(states, ["connecting"]);
});
test("temporary network loss: offline, then live again after reconnect; data callbacks pass through", () => {
  const { sock, states, got } = setup();
  sock.emit("connect"); sock.emit("snapshot", { view: { status: "ASSIGNED" } }); sock.emit("location", { location: { latitude: 1 } }); sock.emit("upstream", { live: false });
  sock.emit("disconnect", "transport close"); sock.emit("connect_error", new Error("xhr poll error")); sock.emit("connect");
  assert.deepEqual(states, ["connecting", "live", "offline", "live"]);
  assert.equal(got.snap.length, 1); assert.equal(got.loc.length, 1); assert.deepEqual(got.up, [{ live: false }]);
});
test("server-initiated disconnect is reconnected manually (socket.io won't do it)", async () => {
  const { sock, states } = setup(); sock.emit("connect"); sock.connected = false; sock.emit("disconnect", "io server disconnect");
  assert.equal(states.at(-1), "offline"); await new Promise((r) => setTimeout(r, 1100)); assert.equal(sock.connectCalls, 1); assert.equal(states.at(-1), "live");
});
test("not this customer's order -> denied and the socket is closed (no retry storm)", () => {
  const { sock, states } = setup(); sock.emit("connect_error", Object.assign(new Error("UNAUTHORIZED"), { data: { code: "UNAUTHORIZED" } }));
  assert.equal(states.at(-1), "denied"); assert.equal(sock.closed, true);
});
test("delivery completed -> ended: tracking stops for good, no reconnection afterwards", async () => {
  const { sock, states, got } = setup(); sock.emit("connect"); sock.emit("ended", { status: "DELIVERED" });
  assert.equal(states.at(-1), "ended"); assert.deepEqual(got.ended, [{ status: "DELIVERED" }]); assert.equal(sock.closed, true);
  sock.emit("disconnect", "io server disconnect"); await new Promise((r) => setTimeout(r, 1100)); assert.equal(sock.connectCalls, 0); assert.equal(states.at(-1), "ended");
});
test("close() stops everything", async () => {
  const { sock, c, states } = setup(); sock.emit("connect"); c.close(); sock.emit("disconnect", "io server disconnect"); await new Promise((r) => setTimeout(r, 1100));
  assert.equal(sock.connectCalls, 0); assert.equal(sock.closed, true); assert.equal(states.at(-1), "live");
});
