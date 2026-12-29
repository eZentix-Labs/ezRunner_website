import test from "node:test";
import assert from "node:assert/strict";
import { createMapsLoader, MapsError } from "../src/lib/googleMapsLoader.js";

const fakeEnv = () => { const win = {}, scripts = []; const doc = { createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) } }; return { win, doc, scripts }; };
const cbOf = (script) => new URL(script.src).searchParams.get("callback");

test("Google Maps loading failure: no key -> NO_KEY (no script is injected)", async () => {
  const e = fakeEnv();
  await assert.rejects(createMapsLoader({ key: "", ...e }).load(), (x) => x instanceof MapsError && x.code === "NO_KEY");
  assert.equal(e.scripts.length, 0);
});
test("Google Maps loading failure: script blocked / offline -> SCRIPT_ERROR, and a retry is possible", async () => {
  const e = fakeEnv(), l = createMapsLoader({ key: "K", ...e });
  const p = l.load(); e.scripts[0].onerror(); await assert.rejects(p, { code: "SCRIPT_ERROR" });
  const p2 = l.load(); assert.equal(e.scripts.length, 2, "a new attempt injects a new script");
  e.win.google = { maps: { Map() {} } }; e.win[cbOf(e.scripts[1])](); assert.ok(await p2);
});
test("Google Maps loading failure: key rejected (billing / referrer / API not enabled) -> AUTH_FAILURE", async () => {
  const e = fakeEnv(), l = createMapsLoader({ key: "K", ...e });
  const p = l.load(); e.win.gm_authFailure(); await assert.rejects(p, { code: "AUTH_FAILURE" });
});
test("Google Maps loading failure: never loads -> TIMEOUT", async () => {
  const e = fakeEnv(); await assert.rejects(createMapsLoader({ key: "K", timeoutMs: 20, ...e }).load(), { code: "TIMEOUT" });
});
test("loads once, URL carries only the browser key + async loading; second call is cached", async () => {
  const e = fakeEnv(), l = createMapsLoader({ key: "BROWSER KEY&x", ...e });
  const p = l.load(), q = l.load(); assert.equal(e.scripts.length, 1, "single script for concurrent callers");
  const u = new URL(e.scripts[0].src); assert.equal(u.origin + u.pathname, "https://maps.googleapis.com/maps/api/js"); assert.equal(u.searchParams.get("key"), "BROWSER KEY&x"); assert.equal(u.searchParams.get("loading"), "async");
  e.win.google = { maps: { Map() {} } }; e.win[u.searchParams.get("callback")]();
  assert.equal(await p, await q); assert.equal(await l.load(), e.win.google.maps); assert.equal(e.scripts.length, 1);
});
test("script that loads without the Map class is reported, not trusted", async () => {
  const e = fakeEnv(), l = createMapsLoader({ key: "K", ...e }); const p = l.load(); e.win.google = {}; e.win[cbOf(e.scripts[0])](); await assert.rejects(p, { code: "SCRIPT_ERROR" });
});
