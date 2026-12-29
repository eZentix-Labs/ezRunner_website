import test from "node:test";
import assert from "node:assert/strict";
import { buildRegistry, publicView } from "../src/registry.js";
import { envOf } from "./helpers.js";

const entry = (o = {}) => ({ id: "r-one", slug: "r-one", name: "R1", adapter: "zenos", apiUrlEnv: "R1_URL", ...o });

test("restaurant without its API URL env var is skipped, with a warning", () => {
  const reg = buildRegistry(envOf({}), { entries: [entry()] });
  assert.equal(reg.all().length, 0);
  assert.match(reg.warnings[0], /R1_URL is not set/);
});
test("valid URL is trimmed; only 6-digit PIN codes are kept", () => {
  const reg = buildRegistry(envOf({ R1_URL: "https://api.example.com/api/" }), { entries: [entry({ delivery: { pincodes: ["700001", "abc", 12] } })] });
  assert.equal(reg.get("r-one").apiUrl, "https://api.example.com/api");
  assert.deepEqual(reg.get("r-one").delivery.pincodes, ["700001"]);
});
test("production refuses plain http (non-local) and credentials in URL", () => {
  const prod = { NODE_ENV: "production", CORS_ORIGINS: "https://x.com" };
  assert.equal(buildRegistry(envOf({ ...prod, R1_URL: "http://api.example.com/api" }), { entries: [entry()] }).all().length, 0);
  assert.equal(buildRegistry(envOf({ ...prod, R1_URL: "https://u:p@api.example.com/api" }), { entries: [entry()] }).all().length, 0);
});
test("duplicate slugs and id!=slug are rejected", () => {
  const env = envOf({ R1_URL: "https://a.com/api" });
  assert.equal(buildRegistry(env, { entries: [entry(), entry()] }).all().length, 1);
  assert.equal(buildRegistry(env, { entries: [entry({ id: "x" })] }).all().length, 0);
});
test("publicView never exposes the private API URL or env name", () => {
  const reg = buildRegistry(envOf({ R1_URL: "https://secret-host.example.com/api" }), { entries: [entry()] });
  const json = JSON.stringify(publicView(reg.get("r-one")));
  assert.ok(!json.includes("secret-host") && !json.includes("R1_URL") && !json.includes("apiUrl"));
});
test("env validation: production needs CORS origins and no mock", () => {
  assert.ok(envOf({ NODE_ENV: "production" }).problems.some((p) => /CORS_ORIGINS/.test(p)));
  assert.ok(envOf({ NODE_ENV: "production", CORS_ORIGINS: "https://x.com", ENABLE_MOCK_RESTAURANTS: "true" }).problems.some((p) => /MOCK/.test(p)));
  assert.equal(envOf({}).problems.length, 0);
});
