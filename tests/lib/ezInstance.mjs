// Starts a private ezRunner backend (port 5101) whose Hotel KHOAI URL is FORCED to the isolated sandbox via process env
// (dotenv never overrides it), so e2e tests can never touch the real restaurant API configured in .env.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SANDBOX = "http://localhost:5001/api";
export const EZ = "http://localhost:5101";
export async function startEz() {
  const child = spawn(process.execPath, ["src/server.js"], { cwd: path.join(ROOT, "backend"), stdio: "ignore", env: { ...process.env, PORT: "5101", RESTAURANT_HOTEL_KHOAI_API_URL: SANDBOX, ENABLE_MOCK_RESTAURANTS: "false", GOOGLE_MAPS_SERVER_API_KEY: "" } });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(`${EZ}/api/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
  const stop = () => { try { child.kill(); } catch { /* */ } };
  process.on("exit", stop);
  return stop;
}
