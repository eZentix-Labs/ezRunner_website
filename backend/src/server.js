import http from "node:http";
import { loadEnv } from "./env.js";
import { buildRegistry } from "./registry.js";
import { createApp } from "./app.js";
import { attachTracking } from "./tracking/socket.js";

const env = loadEnv();
if (env.problems.length) { console.error("[ezRunner] Invalid configuration:\n - " + env.problems.join("\n - ")); process.exit(1); }
const registry = buildRegistry(env);
for (const w of registry.warnings) console.warn("[ezRunner] registry:", w);
if (!registry.all().length) console.warn("[ezRunner] No restaurants are configured - set the *_API_URL variables (see .env.example).");
if (!env.googleServerKey) console.warn("[ezRunner] GOOGLE_MAPS_SERVER_API_KEY not set - live tracking works, but no route line / Google ETA.");
const app = createApp({ env, registry });
const server = http.createServer(app);
attachTracking(server, { env, registry, adapterFor: app.locals.adapterFor, staleSeconds: env.trackStaleSeconds });
server.listen(env.port, () => console.log(`[ezRunner] API + live tracking on :${env.port} | ${registry.all().map((r) => r.slug).join(", ") || "no restaurants"}`));
