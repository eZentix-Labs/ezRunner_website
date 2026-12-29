import test from "node:test";
import assert from "node:assert/strict";
import { decodePolyline, ageSeconds, isStale, glideMs, lerpPoint, shouldRefreshRoute, boundsOf, insideBounds, haversineMeters, etaText, agoText, toLatLng } from "../src/lib/trackingMath.js";
import { stageOf, STAGES } from "../src/ordering/utils/trackingStages.js";

test("polyline decoding matches Google's reference example", () => {
  const p = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.deepEqual(p, [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }]);
  assert.deepEqual(decodePolyline(""), []);
});
test("stale location: age uses the server clock (skew-safe) and the threshold", () => {
  const now = 1_000_000_000_000, at = new Date(now - 120_000).toISOString();
  assert.equal(ageSeconds(at, { serverNow: now, receivedAt: now }, now), 120);
  // device clock is an hour BEHIND the server: fix was 120 s old when received; 10 s later (device time) it is 130 s old
  const dev0 = now - 3_600_000, serverAtReceipt = now, atFix = new Date(serverAtReceipt - 120_000).toISOString();
  assert.equal(ageSeconds(atFix, { serverNow: serverAtReceipt, receivedAt: dev0 }, dev0 + 10_000), 130, "a wrong device clock doesn't change the age");
  assert.equal(isStale(91, 90), true); assert.equal(isStale(90, 90), false);
  assert.equal(agoText(5), "just now"); assert.equal(agoText(45), "45s ago"); assert.equal(agoText(180), "3 min ago");
});
test("marker gliding is interpolation between two REAL fixes only (clamped, never extrapolated)", () => {
  const a = { lat: 22, lng: 88 }, b = { lat: 22.01, lng: 88.01 };
  assert.deepEqual(lerpPoint(a, b, 0), a); assert.deepEqual(lerpPoint(a, b, 1), b); assert.deepEqual(lerpPoint(a, b, 5), b, "t>1 never overshoots"); assert.deepEqual(lerpPoint(a, b, -1), a);
  assert.equal(glideMs("2026-01-01T00:00:00Z", "2026-01-01T00:00:00.200Z"), 1000); assert.equal(glideMs("2026-01-01T00:00:00Z", "2026-01-01T00:00:15Z"), 8000); assert.equal(glideMs("2026-01-01T00:00:00Z", "2026-01-01T00:00:04Z"), 4000);
});
test("route refresh only when the rider moved >100 m or 45 s passed (cost control)", () => {
  const p = { lat: 22.58, lng: 88.37 }, last = { point: p, at: 1000 };
  assert.equal(shouldRefreshRoute(null, p, 1000), true);
  assert.equal(shouldRefreshRoute(last, { lat: 22.5805, lng: 88.37 }, 5000), false);
  assert.equal(shouldRefreshRoute(last, { lat: 22.5815, lng: 88.37 }, 5000), true);
  assert.equal(shouldRefreshRoute(last, p, 1000 + 46_000), true);
});
test("bounds and geometry helpers", () => {
  const b = boundsOf([{ lat: 1, lng: 2 }, { lat: 3, lng: 0 }, null, { lat: NaN, lng: 1 }]); assert.deepEqual(b, { south: 1, north: 3, west: 0, east: 2 });
  assert.equal(boundsOf([]), null); assert.equal(insideBounds(b, { lat: 2, lng: 1 }), true); assert.equal(insideBounds(b, { lat: 4, lng: 1 }), false);
  assert.ok(Math.abs(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111195) < 200);
  assert.equal(toLatLng({ latitude: "1.5", longitude: 2 }).lat, 1.5); assert.equal(toLatLng({ latitude: "x", longitude: 2 }), null); assert.equal(toLatLng(null), null);
  assert.equal(etaText(NaN), null); assert.equal(etaText(420, 0).mins, 7); assert.equal(etaText(5, 0).mins, 1);
});
test("tracking stages map only real backend states", () => {
  const S = (o, d) => stageOf(o && { status: o }, d && d);
  assert.equal(STAGES.length, 7);
  assert.equal(S("PENDING_CONFIRMATION").index, 0); assert.equal(S("CONFIRMED").index, 1); assert.equal(S("PREPARING").index, 2); assert.equal(S("READY").index, 3);
  assert.equal(S("READY", { status: "SEARCHING" }).index, 3, "no rider yet -> not 'rider assigned'");
  assert.equal(S("PREPARING", { status: "ASSIGNED", rider: { name: "R" } }).index, 2, "rider assigned early doesn't skip preparing");
  assert.deepEqual([S("READY", { status: "ASSIGNED", rider: { name: "R" } }).index, S("READY", { status: "ASSIGNED", rider: { name: "R" } }).riderAssigned], [4, true]);
  assert.equal(S("READY", { status: "PICKED_UP", rider: { name: "R" } }).index, 5); assert.equal(S("READY", { status: "AT_CUSTOMER", rider: { name: "R" } }).index, 5);
  assert.equal(S("DELIVERED", { status: "DELIVERED" }).index, 6); assert.equal(S("COMPLETED").index, 6);
  assert.equal(S("AWAITING_PAYMENT").index, -1); assert.equal(S("CANCELLED").cancelled, true); assert.equal(S("READY", { status: "CANCELLED" }).cancelled, true);
});
