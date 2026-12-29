// `npm run check` — probes every configured restaurant's API and says what is wrong, without exposing anything.
import { loadEnv } from "./env.js";
import { buildRegistry } from "./registry.js";
import { createAdapterFor } from "./adapters/index.js";

const env = loadEnv(); const reg = buildRegistry(env);
for (const w of reg.warnings) console.log("registry:", w);
for (const r of reg.all()) {
  if (r.adapter === "mock") { console.log(`${r.slug}: mock (no network)`); continue; }
  try { const p = await createAdapterFor(r, { timeoutMs: env.upstreamTimeoutMs }).getProfile(); console.log(`${r.slug}: OK ${r.apiUrl} — "${p.restaurantName}", delivery ${p.services?.delivery === true ? "ON" : "OFF"}, range ${p.deliveryRange ?? "?"} m`); }
  catch (e) { console.log(`${r.slug}: FAIL ${r.apiUrl} — ${e.code}: ${e.code === "UPSTREAM_NOT_API" ? "something answered, but it is not the restaurant API (another server on that port/URL?)" : e.message}`); }
}
