// Standalone unit tests for the login-hardening helpers: safe post-login redirect
// (src/lib/safe-redirect.ts), trusted client IP (src/lib/client-ip.ts), password
// policy (src/lib/password-policy) and the failed-login buckets
// (src/lib/login-limits.ts + src/lib/rate-limit.ts), app session claims
// (src/lib/session-policy.ts). Run with
// `npm run test:login-hardening` (tsx). Any failing assertion exits non-zero.
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { safeCallbackUrl } from "../src/lib/safe-redirect";
import { clientIpFrom, isCloudflareIp } from "../src/lib/client-ip";
import { BCRYPT_COST, MIN_PASSWORD_LENGTH, passwordPolicyError } from "../src/lib/password-policy";
import {
  adminLoginLimits,
  blockingLimit,
  blockingLoginLimit,
  loginLimits,
  maskIp,
  recordFailure,
  recordLoginFailure,
  recordLoginSuccess,
} from "../src/lib/login-limits";
import { ADMIN_SESSION_SECONDS, createAdminToken, verifyAdminToken } from "../src/lib/admin-session";
import { checkRateLimit, rateLimitBucketCount } from "../src/lib/rate-limit";
import { SESSION_ABSOLUTE_SECONDS, validSessionClaims } from "../src/lib/session-policy";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const headersOf = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

test("callbackUrl: yalnız tek '/' ile başlayan site içi yol kabul edilir", () => {
  assert.equal(safeCallbackUrl("/sozlesmeler"), "/sozlesmeler");
  assert.equal(safeCallbackUrl("/satislar?x=1#a"), "/satislar?x=1#a");
  assert.equal(safeCallbackUrl("/%2F%2Fevil.example"), "/%2F%2Fevil.example");
  for (const bad of [
    null,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "evil.example/x",
    "/\tevil",
    "/a\\b",
  ]) {
    assert.equal(safeCallbackUrl(bad), "/", String(bad));
  }
});

test("istemci IP: X-Forwarded-For'un en sağdaki değeri, yoksa X-Real-IP", () => {
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "203.0.113.7, 149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": " , ", "x-real-ip": "149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-real-ip": "149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({})), null);
});

test("istemci IP: CF-Connecting-IP yalnız eş (en sağdaki XFF) Cloudflare aralığındaysa", () => {
  // proxied (orange): peer is a Cloudflare edge → CF-Connecting-IP is the client
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "162.158.1.20", "cf-connecting-ip": "149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "6.6.6.6, 172.70.1.1", "cf-connecting-ip": "2a02:e0:1::5" })), "2a02:e0:1::5");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "2a06:98c1::7", "cf-connecting-ip": "149.34.216.10" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "::ffff:104.16.0.9", "cf-connecting-ip": "149.34.216.10" })), "149.34.216.10");
  // proxied but header missing/garbage → the peer (never an unparsed value)
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "162.158.1.20" })), "162.158.1.20");
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "162.158.1.20", "cf-connecting-ip": "not-an-ip" })), "162.158.1.20");
  // DNS only (grey): a client-sent CF-Connecting-IP is ignored
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "149.34.216.10", "cf-connecting-ip": "1.2.3.4" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "x-real-ip": "149.34.216.10", "cf-connecting-ip": "1.2.3.4" })), "149.34.216.10");
  assert.equal(clientIpFrom(headersOf({ "cf-connecting-ip": "1.2.3.4" })), null);
  // a spoofed Cloudflare IP left of the peer does not count
  assert.equal(clientIpFrom(headersOf({ "x-forwarded-for": "162.158.1.20, 149.34.216.10", "cf-connecting-ip": "1.2.3.4" })), "149.34.216.10");
  // range edges
  assert.equal(isCloudflareIp("104.23.255.255"), true);
  assert.equal(isCloudflareIp("104.32.0.0"), false);
  assert.equal(isCloudflareIp("2606:4701::1"), false);
  assert.equal(isCloudflareIp("x"), false);
});

test("şifre politikası: uzunluk, yaygın şifre, çeşitlilik, e-posta/ad", () => {
  assert.equal(MIN_PASSWORD_LENGTH, 12);
  assert.match(passwordPolicyError("Kisa-Sifre1")!, /en az 12/);
  assert.match(passwordPolicyError("password1234")!, /yaygın/);
  assert.match(passwordPolicyError("PASSWORD12345")!, /yaygın/);
  assert.match(passwordPolicyError("aaaaaaaaaaaaaaa1")!, /5 farklı/);
  assert.match(passwordPolicyError("mehmet.yilmaz-2026!", { email: "mehmet.yilmaz@firma.com" })!, /e-posta/);
  assert.match(passwordPolicyError("Yilmaz!Kuzey-2026", { name: "Ayşe Yılmaz" }) ?? "", /^$/); // ı ≠ i: not a substring
  assert.match(passwordPolicyError("Yılmaz!Kuzey-2026", { name: "Ayşe Yılmaz" })!, /adını/);
  assert.match(passwordPolicyError("x".repeat(80))!, /en fazla/);
  assert.equal(passwordPolicyError("Mavi-Kedi.Tava-2026", { email: "finans@firma.com", name: "Ayşe Finans" }), null);
});

test("giriş: aynı e-posta+IP 5 hatadan sonra bloklanır, başka IP etkilenmez", () => {
  const a = loginLimits("kurban@firma.com", "198.51.100.1");
  const b = loginLimits("kurban@firma.com", "198.51.100.2");
  for (let i = 0; i < 5; i++) {
    assert.equal(blockingLoginLimit(a), null, `deneme ${i + 1}`);
    recordLoginFailure(a);
  }
  const blocked = blockingLoginLimit(a);
  assert.ok(blocked && blocked.key.startsWith("login-email-ip:"));
  assert.equal(blocked.firstBlock, true);
  assert.equal(blockingLoginLimit(a)?.firstBlock, false, "blok yalnız bir kez audit'lenir");
  assert.equal(blockingLoginLimit(b), null, "kurban kendi IP'sinden girebilir");
});

test("giriş: başarılı giriş o IP'nin e-posta hatalarını sıfırlar", () => {
  const l = loginLimits("kullanici@firma.com", "198.51.100.3");
  for (let i = 0; i < 4; i++) recordLoginFailure(l);
  recordLoginSuccess(l);
  for (let i = 0; i < 4; i++) recordLoginFailure(l);
  assert.equal(blockingLoginLimit(l), null);
});

test("giriş: tek IP'den 30 farklı e-postaya deneme IP kovasını kapatır", () => {
  const ip = "198.51.100.4";
  for (let i = 0; i < 30; i++) {
    const l = loginLimits(`deneme${i}@firma.com`, ip);
    assert.equal(blockingLoginLimit(l), null);
    recordLoginFailure(l);
  }
  const blocked = blockingLoginLimit(loginLimits("yeni@firma.com", ip));
  assert.ok(blocked && blocked.key.startsWith("login-ip:"));
  assert.equal(blockingLoginLimit(loginLimits("yeni@firma.com", "198.51.100.5")), null);
});

test("giriş: çok IP'den tek e-postaya 50 hata e-posta kovasını kapatır", () => {
  for (let i = 0; i < 50; i++) recordLoginFailure(loginLimits("hedef@firma.com", `10.0.${i}.1`));
  const blocked = blockingLoginLimit(loginLimits("hedef@firma.com", "10.9.9.9"));
  assert.ok(blocked && blocked.key.startsWith("login-email:"));
});

test("hız sınırlayıcı: bellek 10.000 kova ile sınırlı", () => {
  for (let i = 0; i < 12_000; i++) checkRateLimit(`flood:${i}`, { max: 1, windowMs: 60_000 });
  assert.ok(rateLimitBucketCount() <= 10_000, String(rateLimitBucketCount()));
});

test(`bcrypt maliyeti ${BCRYPT_COST}; eski 10 maliyetli hash doğrulanmaya devam eder`, () => {
  assert.equal(BCRYPT_COST, 12);
  const t0 = performance.now();
  const h12 = bcrypt.hashSync("Mavi-Kedi.Tava-2026", BCRYPT_COST);
  const hashMs = performance.now() - t0;
  const t1 = performance.now();
  assert.equal(bcrypt.compareSync("Mavi-Kedi.Tava-2026", h12), true);
  const compareMs = performance.now() - t1;
  assert.equal(bcrypt.getRounds(h12), 12);
  const h10 = bcrypt.hashSync("eski-sifre-örnek", 10);
  assert.equal(bcrypt.compareSync("eski-sifre-örnek", h10), true);
  console.log(`    (bu makinede cost 12: hash ${hashMs.toFixed(0)} ms, compare ${compareMs.toFixed(0)} ms)`);
});

test("admin girişi: IP başına 5 hata, tüm IP'lerde toplam 20 hata", () => {
  const a = adminLoginLimits("198.51.100.20");
  for (let i = 0; i < 5; i++) {
    assert.equal(blockingLimit(a), null);
    recordFailure(a);
  }
  assert.ok(blockingLimit(a)?.key.startsWith("admin-login-ip:"));
  for (let i = 0; i < 15; i++) recordFailure(adminLoginLimits(`10.1.${i}.1`));
  assert.equal(blockingLimit(adminLoginLimits("10.9.9.8"))?.key, "admin-login-all");
});

test("IP maskeleme", () => {
  assert.equal(maskIp("203.0.113.7"), "203.0.113.x");
  assert.equal(maskIp("2001:db8:85a3:8d3:1319:8a2e:370:7348"), "2001:db8:85a3:x");
  assert.equal(maskIp(null), null);
});

test("admin token: imza, iat/exp/jti, süre dolumu, kurcalama", () => {
  const secret = "test-admin-secret-0123456789";
  const now = 1_800_000_000;
  const { token, payload } = createAdminToken(secret, now);
  assert.equal(payload.exp - payload.iat, ADMIN_SESSION_SECONDS);
  assert.match(payload.jti, /^[0-9a-f-]{36}$/);
  assert.deepEqual(verifyAdminToken(token, secret, now + 10), payload);
  assert.notEqual(createAdminToken(secret, now).payload.jti, payload.jti, "her girişte yeni jti");
  assert.equal(verifyAdminToken(token, secret, payload.exp), null, "süresi dolmuş");
  assert.equal(verifyAdminToken(token, "baska-secret-0123456789abcd", now + 10), null, "secret değişti");
  const [p, sig] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...payload, exp: payload.exp + 86_400 })).toString("base64url");
  assert.equal(verifyAdminToken(`${forged}.${sig}`, secret, now + 10), null, "payload kurcalandı");
  assert.equal(verifyAdminToken(`${p}.${sig}x`, secret, now + 10), null, "imza kurcalandı");
  assert.equal(verifyAdminToken(`${p}.${sig}.x`, secret, now + 10), null);
  assert.equal(verifyAdminToken("eskistatikhmac0123", secret, now + 10), null, "eski format reddedilir");
  assert.equal(verifyAdminToken(undefined, secret, now), null);
});

test("uygulama oturumu: mutlak ömür, eksik claim (eski token) reddedilir", () => {
  const now = 1_800_000_000;
  const ok = { sid: "s1", authTime: now - 60, sv: 0 };
  assert.deepEqual(validSessionClaims(ok, now), ok);
  assert.equal(validSessionClaims({ ...ok, authTime: now - SESSION_ABSOLUTE_SECONDS + 1 }, now)?.sid, "s1");
  assert.equal(validSessionClaims({ ...ok, authTime: now - SESSION_ABSOLUTE_SECONDS }, now), null, "tam sınırda reddedilir");
  assert.equal(validSessionClaims({ ...ok, authTime: now + 3600 }, now), null, "gelecek tarihli giriş");
  assert.equal(validSessionClaims({ authTime: now, sv: 0 }, now), null, "sid yok");
  assert.equal(validSessionClaims({ sid: "s1", sv: 0 }, now), null, "authTime yok (eski token)");
  assert.equal(validSessionClaims({ sid: "s1", authTime: now }, now), null, "sv yok");
  assert.equal(validSessionClaims({ ...ok, sv: "0" }, now), null, "sv sayı olmalı");
  assert.equal(validSessionClaims(null, now), null);
});

console.log(`\n${passed} test geçti.`);
