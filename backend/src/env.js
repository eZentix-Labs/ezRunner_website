// Loads and validates ezRunner's server-side environment. Private values
// (restaurant API URLs) are read here and NEVER sent to the browser.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(ROOT, ".env") }); // never overwrites existing process env

export function loadEnv(source = process.env) {
  const problems = [];
  const nodeEnv = source.NODE_ENV || "development";
  const isProd = nodeEnv === "production";
  const port = Number(source.PORT || 5100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("PORT must be a valid port number");
  const corsOrigins = String(source.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (isProd && corsOrigins.length === 0) problems.push("CORS_ORIGINS is required in production");
  if (isProd && corsOrigins.includes("*")) problems.push("CORS_ORIGINS must not be * in production");
  const upstreamTimeoutMs = Number(source.UPSTREAM_TIMEOUT_MS || 8000);
  if (!Number.isFinite(upstreamTimeoutMs) || upstreamTimeoutMs < 500) problems.push("UPSTREAM_TIMEOUT_MS must be >= 500");
  const enableMock = String(source.ENABLE_MOCK_RESTAURANTS || "false") === "true";
  if (isProd && enableMock) problems.push("ENABLE_MOCK_RESTAURANTS must be false in production");
  const googleServerKey = String(source.GOOGLE_MAPS_SERVER_API_KEY || "").trim();
  const trackStaleSeconds = Number(source.TRACK_STALE_SECONDS || 90);
  if (!Number.isFinite(trackStaleSeconds) || trackStaleSeconds < 15) problems.push("TRACK_STALE_SECONDS must be >= 15");
  return { googleServerKey, trackStaleSeconds, nodeEnv, isProd, port, corsOrigins, upstreamTimeoutMs, enableMock, problems, source };
}
