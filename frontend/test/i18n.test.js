import test from "node:test";
import assert from "node:assert/strict";
import { LANGS, STRINGS } from "../src/i18n/strings.js";
import { translate, detectLang, KEY } from "../src/i18n/core.js";
import { deliveryMessage } from "../src/i18n/delivery.js";

test("every English UI string exists in Bengali and Hindi (no half-translated screens)", () => {
  for (const code of ["bn", "hi"]) {
    const missing = Object.keys(STRINGS.en).filter((k) => !STRINGS[code][k]);
    assert.deepEqual(missing, [], `${code} is missing: ${missing.join(", ")}`);
    const extra = Object.keys(STRINGS[code]).filter((k) => !(k in STRINGS.en));
    assert.deepEqual(extra, [], `${code} has keys English lacks: ${extra.join(", ")}`);
  }
});

test("placeholders are identical across languages ({n}, {q}, {c}, …)", () => {
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
  for (const code of ["bn", "hi"]) for (const [k, v] of Object.entries(STRINGS.en)) assert.equal(ph(STRINGS[code][k]), ph(v), `${code}:${k}`);
});

test("translate: chosen language, English fallback, then the key; fills placeholders", () => {
  assert.equal(translate("bn", "nav.home"), "হোম");
  assert.equal(translate("hi", "menu.items", { n: 3 }), "3 आइटम");
  assert.equal(translate("xx", "nav.home"), "Home");
  assert.equal(translate("en", "no.such.key"), "no.such.key");
  assert.equal(translate("en", "menu.upTo", { n: 20 }), "Up to 20% OFF");
});

test("detectLang: saved choice wins, then the browser language, else English", () => {
  const store = (v) => ({ getItem: (k) => (k === KEY ? v : null) });
  assert.equal(detectLang(store("hi"), { language: "bn-IN" }), "hi");
  assert.equal(detectLang(store(null), { language: "bn-IN" }), "bn");
  assert.equal(detectLang(store("klingon"), { language: "fr-FR" }), "en");
  assert.equal(detectLang(null, null), "en");
  assert.deepEqual(LANGS.map((l) => l.code), ["en", "bn", "hi"]);
});

test("deliveryMessage translates the known backend codes with the real numbers, and passes unknown reasons through", () => {
  const t = (k, v) => translate("en", k, v);
  assert.equal(deliveryMessage(t, { code: "OUTSIDE_RANGE", message: "x", rangeKm: 6, distanceKm: 9.4 }), "Too far — this restaurant delivers within 6 km (you're 9.4 km away)");
  assert.equal(deliveryMessage(t, { code: "PINCODE_NOT_SERVED", message: "This restaurant doesn't deliver to PIN code 560001" }), "This restaurant doesn't deliver to PIN code 560001");
  assert.equal(deliveryMessage((k, v) => translate("bn", k, v), { code: "ADDRESS_NEEDED", message: "Choose…" }), "ডেলিভারি যাচাই করতে ঠিকানা বেছে নিন");
  assert.equal(deliveryMessage(t, { code: "NO_PAYMENT_METHOD", message: "Cash desk closed" }), "Cash desk closed"); // restaurant's own reason is kept
  assert.equal(deliveryMessage(t, null), "");
});
