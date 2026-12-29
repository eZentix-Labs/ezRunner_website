// Restaurant registry: public metadata from config/*.json + the PRIVATE API URL for each restaurant from the
// environment. The browser only ever sees publicView(); apiUrl never leaves this process. Delivery-only platform.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./env.js";

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "config", f), "utf8")).restaurants || [];

function validateApiUrl(raw, isProd) {
  let u;
  try { u = new URL(String(raw)); } catch { return { error: "is not a valid URL" }; }
  if (!["http:", "https:"].includes(u.protocol)) return { error: "must be http(s)" };
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  if (isProd && u.protocol !== "https:" && !local) return { error: "must use https in production" };
  if (u.username || u.password) return { error: "must not embed credentials" };
  return { url: String(raw).trim().replace(/\/+$/, "") };
}

export function buildRegistry(env, { entries } = {}) {
  const list = entries || [...readJson("restaurants.json"), ...(env.enableMock ? readJson("restaurants.mock.json") : [])];
  const byId = new Map(); const warnings = [];
  for (const r of list) {
    if (r.enabled === false) continue;
    if (!SLUG_RE.test(r.slug || "") || r.id !== r.slug) { warnings.push(`skipped "${r.id}": id must equal a valid slug`); continue; }
    if (byId.has(r.slug)) { warnings.push(`skipped duplicate slug "${r.slug}"`); continue; }
    let apiUrl = null;
    if (r.adapter !== "mock") {
      if (!r.apiUrlEnv) { warnings.push(`skipped "${r.slug}": no apiUrlEnv`); continue; }
      const raw = env.source[r.apiUrlEnv];
      if (!raw) { warnings.push(`skipped "${r.slug}": ${r.apiUrlEnv} is not set`); continue; }
      const v = validateApiUrl(raw, env.isProd);
      if (v.error) { warnings.push(`skipped "${r.slug}": ${r.apiUrlEnv} ${v.error}`); continue; }
      apiUrl = v.url;
    }
    // Public Firebase WEB config for customer phone-OTP login, from an env var holding JSON (validated; bad JSON => login disabled, restaurant still listed).
    let firebase = r.auth?.firebase || null;
    if (r.auth?.firebaseEnv && env.source[r.auth.firebaseEnv]) {
      try {
        const c = JSON.parse(env.source[r.auth.firebaseEnv]);
        if (["apiKey", "authDomain", "projectId", "appId"].every((k) => typeof c[k] === "string" && c[k])) firebase = { apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId, ...(c.messagingSenderId && { messagingSenderId: c.messagingSenderId }) };
        else warnings.push(`"${r.slug}": ${r.auth.firebaseEnv} is missing apiKey/authDomain/projectId/appId — login disabled`);
      } catch { warnings.push(`"${r.slug}": ${r.auth.firebaseEnv} is not valid JSON — login disabled`); }
    }
    byId.set(r.slug, {
      ...r,
      delivery: { pincodes: (r.delivery?.pincodes || []).map(String).filter((p) => /^\d{6}$/.test(p)), timezone: r.delivery?.timezone || null, feePerKm: Number(r.delivery?.feePerKm) > 0 ? Number(r.delivery.feePerKm) : null },
      auth: { ...(r.auth || {}), firebase: null },
      capabilities: { guestOrdering: false, onlinePayment: false, coupons: false, ...(r.capabilities || {}) },
      apiUrl,
    });
    byId.get(r.slug).auth.firebase = firebase;
  }
  return { get: (slug) => byId.get(slug) || null, all: () => [...byId.values()], warnings };
}

/** What the browser may see. No apiUrl, no env names. */
export function publicView(r) {
  return {
    id: r.id, slug: r.slug, name: r.name, nameBn: r.nameBn || null, description: r.description || null,
    logo: r.logo || null, wordmark: r.wordmark || null, cover: r.cover || null,
    address: r.address || null, city: r.city || null, area: r.area || null, coordinates: r.coordinates || null,
    contact: r.contact || {}, cuisines: r.cuisines || [], capabilities: r.capabilities,
    servesPincodes: r.delivery.pincodes, feePerKm: r.delivery.feePerKm,
    auth: { type: r.auth?.type || "none", firebase: r.auth?.firebase || null }, // Firebase WEB config is public by design
    theme: r.theme || {}, mock: Boolean(r.mock),
  };
}
