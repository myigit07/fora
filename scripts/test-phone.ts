// Standalone unit tests for phone formatting/validation (src/lib/phone.ts +
// src/lib/phone-validation.ts). No jest/vitest in this repo — run with
// `npm run test:phone` (tsx). Any failing assertion throws and the process exits
// non-zero. Expected strings are written BY HAND.
import assert from "node:assert/strict";
import {
  formatPhoneForDisplay,
  hasCountryCode,
  phoneMatchesQuery,
  phoneSearchDigits,
} from "../src/lib/phone";
import { normalizePhoneInput, resolvePhoneForWrite } from "../src/lib/phone-validation";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function ok(result: ReturnType<typeof normalizePhoneInput>): string | null {
  assert.equal(result.ok, true, result.ok ? "" : result.error);
  return result.ok ? result.value : null;
}

function fails(result: ReturnType<typeof normalizePhoneInput>, contains: string): void {
  assert.equal(result.ok, false, "hata bekleniyordu");
  if (!result.ok) assert.ok(result.error.includes(contains), result.error);
}

console.log("Müşteri / Firma (ülke kodu zorunlu):");

test("boş numara → null (alan isteğe bağlı)", () => {
  assert.equal(ok(normalizePhoneInput("", "COUNTRY_CODE_REQUIRED")), null);
  assert.equal(ok(normalizePhoneInput("   ", "COUNTRY_CODE_REQUIRED")), null);
  assert.equal(ok(normalizePhoneInput(undefined, "COUNTRY_CODE_REQUIRED")), null);
});

test("ülke kodlu TR cep → uluslararası biçim", () => {
  assert.equal(ok(normalizePhoneInput("+905321234567", "COUNTRY_CODE_REQUIRED")), "+90 532 123 45 67");
  assert.equal(ok(normalizePhoneInput("0090 532 123 45 67", "COUNTRY_CODE_REQUIRED")), "+90 532 123 45 67");
});

test("yabancı numaralar kabul edilir", () => {
  assert.equal(ok(normalizePhoneInput("+44 20 7946 0958", "COUNTRY_CODE_REQUIRED")), "+44 20 7946 0958");
  assert.equal(ok(normalizePhoneInput("+7 912 345 67 89", "COUNTRY_CODE_REQUIRED")), "+7 912 345 67 89");
});

test("ülke kodu yoksa reddedilir", () => {
  fails(normalizePhoneInput("0532 123 45 67", "COUNTRY_CODE_REQUIRED"), "ülke koduyla");
});

test("geçersiz numara reddedilir (isValid)", () => {
  fails(normalizePhoneInput("+90 111 111 11 11", "COUNTRY_CODE_REQUIRED"), "Geçerli bir telefon");
  fails(normalizePhoneInput("+90 532", "COUNTRY_CODE_REQUIRED"), "Geçerli bir telefon");
});

test("hata mesajına bağlam eklenir (Firma: hangi numara)", () => {
  fails(normalizePhoneInput("0212 555 44 33", "COUNTRY_CODE_REQUIRED", "İletişim No 2"), "İletişim No 2: ");
});

console.log("Acente (ülke kodu zorunlu değil, kodsuz = TR):");

test("kodsuz TR cep → ulusal biçim 0532 123 45 67", () => {
  assert.equal(ok(normalizePhoneInput("05321234567", "TR_DEFAULT")), "0532 123 45 67");
  assert.equal(ok(normalizePhoneInput("5321234567", "TR_DEFAULT")), "0532 123 45 67");
});

test("kodsuz TR sabit hat → ulusal biçim", () => {
  assert.equal(ok(normalizePhoneInput("02125554433", "TR_DEFAULT")), "(0212) 555 44 33");
});

test("ülke kodlu numara → uluslararası biçim", () => {
  assert.equal(ok(normalizePhoneInput("+90 532 123 45 67", "TR_DEFAULT")), "+90 532 123 45 67");
  assert.equal(ok(normalizePhoneInput("+44 20 7946 0958", "TR_DEFAULT")), "+44 20 7946 0958");
});

test("geçersiz numara reddedilir", () => {
  fails(normalizePhoneInput("0111 111 11 11", "TR_DEFAULT"), "Geçerli bir telefon");
});

console.log("Güncelleme — değişmeyen kayıtlı değer doğrulanmaz:");

test("aynı (eski, geçersiz) değer aynen korunur", () => {
  assert.equal(ok(resolvePhoneForWrite("0111 111 11 11", "0111 111 11 11", "TR_DEFAULT")), "0111 111 11 11");
  assert.equal(ok(resolvePhoneForWrite("0555 555 55 55", "0555 555 55 55", "COUNTRY_CODE_REQUIRED")), "0555 555 55 55");
});

test("baş/son boşluk farkı değişiklik sayılmaz", () => {
  assert.equal(ok(resolvePhoneForWrite(" 0555 555 55 55 ", "0555 555 55 55", "COUNTRY_CODE_REQUIRED")), "0555 555 55 55");
});

test("değişen değer doğrulanır", () => {
  fails(resolvePhoneForWrite("0555 555 55 56", "0555 555 55 55", "COUNTRY_CODE_REQUIRED"), "ülke koduyla");
  assert.equal(
    ok(resolvePhoneForWrite("+905555555556", "0555 555 55 55", "COUNTRY_CODE_REQUIRED")),
    "+90 555 555 55 56",
  );
});

test("silinen numara → null; boş kalan boş → null", () => {
  assert.equal(ok(resolvePhoneForWrite("", "+90 532 123 45 67", "COUNTRY_CODE_REQUIRED")), null);
  assert.equal(ok(resolvePhoneForWrite("", null, "COUNTRY_CODE_REQUIRED")), null);
});

console.log("Gösterim (veri değişmez):");

test("ülke kodlu → uluslararası, kodsuz → TR ulusal", () => {
  assert.equal(formatPhoneForDisplay("+905321234567"), "+90 532 123 45 67");
  assert.equal(formatPhoneForDisplay("05321234567"), "0532 123 45 67");
  assert.equal(formatPhoneForDisplay("0090 532 123 45 67"), "+90 532 123 45 67");
});

test("ayrıştırılamayan değer olduğu gibi gösterilir", () => {
  assert.equal(formatPhoneForDisplay("dahili 123"), "dahili 123");
  assert.equal(formatPhoneForDisplay("12"), "12");
  // Geçersiz eski kayıt bozulmadan aynen kalır (staging'de gerçek örnek).
  assert.equal(formatPhoneForDisplay("0111 111 11 11"), "0111 111 11 11");
});

test("boş / null → boş metin", () => {
  assert.equal(formatPhoneForDisplay(null), "");
  assert.equal(formatPhoneForDisplay("  "), "");
});

test("hasCountryCode", () => {
  assert.equal(hasCountryCode("+90 532"), true);
  assert.equal(hasCountryCode("0090 532"), true);
  assert.equal(hasCountryCode("0532"), false);
});

console.log("Rakam bazlı arama:");

test("biçimden bağımsız eşleşme", () => {
  const stored = "+90 532 123 45 67";
  assert.equal(phoneMatchesQuery(stored, "5321234567"), true);
  assert.equal(phoneMatchesQuery(stored, "05321234567"), true);
  assert.equal(phoneMatchesQuery(stored, "905321234567"), true);
  assert.equal(phoneMatchesQuery(stored, "0532 123"), true);
  assert.equal(phoneMatchesQuery("0532 123 45 67", "+90532123"), true);
});

test("3 rakamdan az ya da farklı numara eşleşmez", () => {
  assert.equal(phoneMatchesQuery("+90 532 123 45 67", "53"), false);
  assert.equal(phoneMatchesQuery("+90 532 123 45 67", "5559999"), false);
  assert.equal(phoneMatchesQuery(null, "532"), false);
  assert.equal(phoneMatchesQuery("+90 532 123 45 67", "Ahmet"), false);
});

test("phoneSearchDigits boş için boş", () => {
  assert.equal(phoneSearchDigits(null), "");
});

console.log(`\n${passed} test geçti.`);
