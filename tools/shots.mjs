// Exact-viewport screenshots via Chrome DevTools Protocol (no deps; Node 22+).
//   node tools/shots.mjs <outDir> <name> <path> [--full] [--lang=bn] [--widths=1440,390]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [out, name, route, ...flags] = process.argv.slice(2);
const full = flags.includes("--full");
const lang = flags.find((f) => f.startsWith("--lang="))?.slice(7);
const widths = (flags.find((f) => f.startsWith("--widths="))?.slice(9) || "1440,1366,768,390,360").split(",").map(Number);
const BASE = process.env.BASE || "http://localhost:5210";
const CH = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CH, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=D:/DevCache/temp/ezr-cdp-${port}`, "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === "page")) break; } catch { /* starting */ } await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
fs.mkdirSync(out, { recursive: true });
await send("Page.enable"); await send("Runtime.enable");
for (const w of widths) {
  const h = w >= 1000 ? 900 : w >= 700 ? 1024 : 844;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  if (lang) { await send("Page.navigate", { url: BASE + "/" }); await sleep(1500); await send("Runtime.evaluate", { expression: `localStorage.setItem('ezr.lang','${lang}')` }); }
  const nv = await send("Page.navigate", { url: BASE + route }); if (nv.error) console.warn("NAV", nv.error.message);
  await sleep(6000);
  const loc = await send("Runtime.evaluate", { expression: "location.pathname", returnByValue: true }); if (loc.result.result.value !== route.split("?")[0]) console.warn("WARN", name, w, "at", loc.result.result.value);
  let clip;
  if (full) {
    const m = await send("Page.getLayoutMetrics");
    const hh = Math.min(Math.ceil(m.result.cssContentSize.height), 6000);
    clip = { x: 0, y: 0, width: w, height: hh, scale: 1 };
  }
  const r = await send("Page.captureScreenshot", { format: "png", ...(clip && { clip, captureBeyondViewport: true }) });
  fs.writeFileSync(path.join(out, `${name}-${w}.png`), Buffer.from(r.result.data, "base64"));
}
ws.close(); chrome.kill();
