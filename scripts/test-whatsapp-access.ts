// Standalone unit tests for the WhatsApp access rules (src/lib/whatsapp-access.ts):
// a number is served only while its linked user is active, in the same company and
// not SATIS; the commission tool follows the user's CURRENT role; linking checks;
// the per-number hourly limit (src/lib/whatsapp-limits.ts) notifies once per window.
// Run with `npm run test:whatsapp-access` (tsx). Any failing assertion exits non-zero.
import assert from "node:assert/strict";
import { canSeeCommissionData, servedWhatsAppRole, whatsAppLinkError } from "../src/lib/whatsapp-access";
import { checkNumberRateLimit, WHATSAPP_LIMITS } from "../src/lib/whatsapp-limits";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const user = (over: Partial<{ isActive: boolean; role: "FINANS" | "YONETICI" | "SATIS"; companyId: string }> = {}) => ({
  isActive: true, role: "FINANS" as const, companyId: "c1", ...over,
});

test("bağlı aktif FINANS/YONETICI kullanıcıya hizmet verilir (rol canlı)", () => {
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: user() }), "FINANS");
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: user({ role: "YONETICI" }) }), "YONETICI");
});

test("bağlı kullanıcı yok / pasif / SATIS / başka şirket → hizmet yok", () => {
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: null }), null);
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: user({ isActive: false }) }), null);
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: user({ role: "SATIS" }) }), null);
  assert.equal(servedWhatsAppRole({ companyId: "c1", user: user({ companyId: "c2" }) }), null);
});

test("komisyon aracı yalnız güncel rol FINANS/YONETICI iken", () => {
  assert.equal(canSeeCommissionData("FINANS"), true);
  assert.equal(canSeeCommissionData("YONETICI"), true);
  assert.equal(canSeeCommissionData("SATIS"), false);
  assert.equal(canSeeCommissionData(null), false);
});

test("bağlama kontrolü: aynı şirket, aktif, SATIS değil", () => {
  assert.equal(whatsAppLinkError(user(), "c1"), null);
  assert.match(whatsAppLinkError(null, "c1")!, /bulunamadı/);
  assert.match(whatsAppLinkError(user({ companyId: "c2" }), "c1")!, /bulunamadı/);
  assert.match(whatsAppLinkError(user({ isActive: false }), "c1")!, /Pasif/);
  assert.match(whatsAppLinkError(user({ role: "SATIS" }), "c1")!, /Satış/);
});

test("numara başına saatlik sınır: sınırdan sonra yalnız ilk mesajda uyarı", () => {
  const phone = "+905550000099";
  for (let i = 0; i < WHATSAPP_LIMITS.perNumberPerHour; i++) {
    assert.deepEqual(checkNumberRateLimit(phone), { limited: false });
  }
  assert.deepEqual(checkNumberRateLimit(phone), { limited: true, notify: true });
  assert.deepEqual(checkNumberRateLimit(phone), { limited: true, notify: false });
  assert.deepEqual(checkNumberRateLimit("+905550000098"), { limited: false });
});

console.log(`\n${passed} test geçti.`);
