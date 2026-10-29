// Standalone tests for the origin lockdown helpers (src/lib/origin-auth.ts):
// secret on/off, header compare, /api/health exemption, and that src/proxy.ts
// applies the check before any other work. Run with `npm run test:origin-auth`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ORIGIN_AUTH_HEADER, isOriginAuthExempt, originAuthOk, originAuthSecret } from "../src/lib/origin-auth";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

(async () => {
  await test("sır tanımsız/boş → kontrol kapalı", () => {
    assert.equal(originAuthSecret(undefined), null);
    assert.equal(originAuthSecret(""), null);
    assert.equal(originAuthSecret("   "), null);
    assert.equal(originAuthSecret("  s3cret  "), "s3cret");
  });

  await test("başlık: yalnız birebir aynı değer geçer", async () => {
    const s = "Zq9-uX4_long-random-secret-value-0123456789";
    assert.equal(await originAuthOk(s, s), true);
    assert.equal(await originAuthOk(s, null), false);
    assert.equal(await originAuthOk(s, ""), false);
    assert.equal(await originAuthOk(s, s + "x"), false);
    assert.equal(await originAuthOk(s, s.slice(0, -1)), false);
    assert.equal(await originAuthOk(s, s.toUpperCase()), false);
    assert.equal(await originAuthOk(s, ` ${s}`), false);
  });

  await test("muafiyet yalnız /api/health", () => {
    assert.equal(isOriginAuthExempt("/api/health"), true);
    for (const p of ["/", "/login", "/api/health/x", "/api/healthz", "/api/whatsapp", "/admin", "/api/auth/session"]) {
      assert.equal(isOriginAuthExempt(p), false, p);
    }
  });

  await test("proxy.ts: kontrol her şeyden önce, başlık uygulamaya iletilmez", () => {
    const src = readFileSync(join(__dirname, "..", "src", "proxy.ts"), "utf8");
    const body = src.slice(src.indexOf("export async function proxy("));
    const check = body.indexOf("originAuthOk(");
    assert.ok(check > 0, "originAuthOk çağrılmalı");
    assert.ok(check < body.indexOf("createNonce()"), "kontrol CSP/oturum işinden önce olmalı");
    assert.ok(body.includes("process.env.ORIGIN_AUTH_SECRET"));
    assert.ok(body.includes("requestHeaders.delete(ORIGIN_AUTH_HEADER)"));
    assert.equal(ORIGIN_AUTH_HEADER, "x-origin-auth");
  });

  console.log(`\n${passed} test geçti.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
