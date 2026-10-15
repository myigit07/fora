// Standalone unit tests for phone formatting/validation (src/lib/phone.ts +
// src/lib/phone-validation.ts). No jest/vitest in this repo — run with
// `npm run test:phone` (tsx). Any failing assertion throws and the process exits
// non-zero. Expected strings are written BY HAND.
import assert from "node:assert/strict";
import {
  composePhone,
  formatNationalDigits,
  formatPhoneForDisplay,
  hasCountryCode,
  maxNationalDigits,
  phoneMatchesQuery,
  phoneSearchDigits,
  sanitizeCountryCode,
  splitPhoneForInput,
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

console.log("Acente (artık müşteriyle aynı kural):");

test("acentede de ülke kodu zorunlu; kodsuz numara reddedilir", () => {
  fails(normalizePhoneInput("05321234567", "COUNTRY_CODE_REQUIRED"), "ülke koduyla");
  assert.equal(ok(normalizePhoneInput("+90 532 123 45 67", "COUNTRY_CODE_REQUIRED")), "+90 532 123 45 67");
});

console.log("İki kutulu giriş (PhoneInput yardımcıları):");

test("+90: XXX XXX XX XX ve 10 rakam sınırı", () => {
  assert.equal(maxNationalDigits("90"), 10);
  assert.equal(formatNationalDigits("90", "532"), "532");
  assert.equal(formatNationalDigits("90", "5321234"), "532 123 4");
  assert.equal(formatNationalDigits("90", "5321234567"), "532 123 45 67");
  assert.equal(formatNationalDigits("90", "53212345678999"), "532 123 45 67");
  assert.equal(formatNationalDigits("90", "532-12a3 45"), "532 123 45");
});
test("diğer kodlar: ülke kodu dahil en fazla 15 rakam, 3'erli gruplar (son grup ≤ 4)", () => {
  assert.equal(maxNationalDigits("44"), 13);
  assert.equal(maxNationalDigits("7"), 14);
  assert.equal(formatNationalDigits("44", "2079460958"), "207 946 0958");
  assert.equal(formatNationalDigits("49", "1234567"), "123 4567");
  assert.equal(formatNationalDigits("44", "12345678901234567").replace(/ /g, "").length, 13);
});
test("ülke kodu kutusu yalnız rakam, en fazla 3", () => {
  assert.equal(sanitizeCountryCode("+9a0"), "90");
  assert.equal(sanitizeCountryCode("12345"), "123");
});
test("birleştirme: boş numara → boş değer; aksi hâlde +kod numara", () => {
  assert.equal(composePhone("90", ""), "");
  assert.equal(composePhone("90", "5321234567"), "+90 532 123 45 67");
  assert.equal(composePhone("44", "2079460958"), "+44 207 946 0958");
});
test("kayıtlı değeri kutulara bölme", () => {
  assert.deepEqual(splitPhoneForInput(""), { countryCode: "90", national: "" });
  assert.deepEqual(splitPhoneForInput("+90 532 123 45 67"), { countryCode: "90", national: "5321234567" });
  // Kodsuz eski acente kaydı → +90 olarak bölünür.
  assert.deepEqual(splitPhoneForInput("0532 111 22 33"), { countryCode: "90", national: "5321112233" });
  assert.deepEqual(splitPhoneForInput("+44 20 7946 0958"), { countryCode: "44", national: "2079460958" });
  // Ayrıştırılamayan eski değer → null (olduğu gibi gösterilir).
  assert.equal(splitPhoneForInput("dahili 12"), null);
});
test("+90 birleşik değer sunucunun kaydettiği biçimle aynı (değişmemiş sayılır)", () => {
  const stored = ok(normalizePhoneInput("+905321234567", "COUNTRY_CODE_REQUIRED"));
  const parts = splitPhoneForInput(stored)!;
  assert.equal(composePhone(parts.countryCode, parts.national), stored);
});

console.log("Güncelleme — değişmeyen kayıtlı değer doğrulanmaz:");

test("aynı (eski, geçersiz) değer aynen korunur", () => {
  assert.equal(ok(resolvePhoneForWrite("0111 111 11 11", "0111 111 11 11", "COUNTRY_CODE_REQUIRED")), "0111 111 11 11");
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
