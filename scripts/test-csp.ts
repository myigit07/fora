// Standalone unit tests for the app CSP builder (src/lib/csp.ts): nonce + strict-dynamic
// script-src without 'unsafe-inline', R2 image hosts, enforce vs report-only.
// Run with `npm run test:csp` (tsx). Any failing assertion exits non-zero.
import assert from "node:assert/strict";
import { buildCsp, createNonce, r2ImageSources } from "../src/lib/csp";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

test("nonce: her çağrıda yeni, base64 (Next'in nonce regex'ine uyar)", () => {
  const a = createNonce(), b = createNonce();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9+/]{22}==$/);
});

test("script-src: nonce + strict-dynamic, unsafe-inline yok; unsafe-eval yalnız dev", () => {
  const prod = buildCsp({ nonce: "abc", isDev: false, mode: "enforce", imgSources: [] });
  const s = directive(prod, "script-src");
  assert.ok(s.includes("'nonce-abc'") && s.includes("'strict-dynamic'"));
  assert.ok(!s.includes("unsafe-inline") && !s.includes("unsafe-eval"));
  assert.ok(directive(buildCsp({ nonce: "abc", isDev: true, mode: "enforce", imgSources: [] }), "script-src").includes("'unsafe-eval'"));
});

test("sabit direktifler ve img-src (https: yok)", () => {
  const csp = buildCsp({ nonce: "n", isDev: false, mode: "enforce", imgSources: ["https://r2.example"] });
  for (const d of ["default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'", "upgrade-insecure-requests"]) {
    assert.ok(csp.split("; ").includes(d), d);
  }
  assert.equal(directive(csp, "img-src"), "img-src 'self' data: blob: https://r2.example");
  assert.ok(!/\bhttps:(\s|;|$)/.test(csp), "çıplak https: kaynağı yok");
});

test("report-only: upgrade-insecure-requests yok (report-only'de yok sayılır)", () => {
  assert.ok(!buildCsp({ nonce: "n", isDev: false, mode: "report-only", imgSources: [] }).includes("upgrade-insecure-requests"));
});

test("R2 img kaynakları: endpoint / account id / IP / bozuk değer", () => {
  assert.deepEqual(r2ImageSources({ R2_ENDPOINT: "https://acc123.r2.cloudflarestorage.com" }), [
    "https://acc123.r2.cloudflarestorage.com",
    "https://*.acc123.r2.cloudflarestorage.com",
  ]);
  assert.deepEqual(r2ImageSources({ R2_ACCOUNT_ID: "acc123" }), [
    "https://acc123.r2.cloudflarestorage.com",
    "https://*.acc123.r2.cloudflarestorage.com",
  ]);
  assert.deepEqual(r2ImageSources({ R2_ENDPOINT: "https://127.0.0.1:9" }), ["https://127.0.0.1:9"]);
  assert.deepEqual(r2ImageSources({ R2_ENDPOINT: "not a url" }), []);
  assert.deepEqual(r2ImageSources({ R2_ACCOUNT_ID: "x; script-src *" }), []);
  assert.deepEqual(r2ImageSources({}), []);
});

console.log(`\n${passed} test geçti.`);
