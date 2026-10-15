// Yetki haritası testi (src/lib/permissions.ts). Run with `npm run test:permissions` (tsx).
//
// Fikstür haritadan TÜRETİLMEZ: sahibin onayladığı matris satırları harfiyen
// (E = görür+işlem yapar, O = yalnız görür, H = erişim yok) ELLE yazılmıştır.
// Satır türü:
//   view   → E veya O izin verir (sayfa / liste / indirme okuma yetkisi)
//   action → yalnız E izin verir (yazma / üretme işlemi)
// Harita ile fikstür arasında tek bir fark (eksik/fazla anahtar dahil) testi düşürür.
import assert from "node:assert/strict";
import {
  PERMISSIONS,
  PERMISSION_KEYS,
  can,
  homeFor,
  pagePermissionFor,
  type PermissionKey,
} from "../src/lib/permissions";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

type Letter = "E" | "O" | "H";
type Row = { key: string; kind: "view" | "action"; YON: Letter; FIN: Letter; SAT: Letter; row: string };

// Sütun sırası: YONETICI | FINANS | SATIS — matristen kopyalandı.
const MATRIX: Row[] = [
  // RAPORLAR / LOG
  { key: "dashboard.view", kind: "view", YON: "O", FIN: "E", SAT: "H", row: "Genel Bakış" },
  { key: "reports.view", kind: "view", YON: "O", FIN: "E", SAT: "H", row: "5 Raporlar + Acente detay raporu" },
  { key: "reports.export", kind: "action", YON: "E", FIN: "E", SAT: "H", row: "Rapor Excel/PDF export" },
  { key: "auditLog.view", kind: "view", YON: "E", FIN: "E", SAT: "H", row: "Log Kayıtları view + Excel export" },

  // SÖZLEŞME VE SATIŞ
  { key: "contract.view", kind: "view", YON: "O", FIN: "E", SAT: "O", row: "Sözleşme listesi + Sözleşme Kartı" },
  { key: "sale.exportExcel", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Satış listesi Excel" },
  { key: "sale.create", kind: "action", YON: "H", FIN: "E", SAT: "E", row: "Yeni Satış / Hızlı Yeni Satış / Toplu Sözleşme" },
  { key: "contract.buyersFeatures.edit", kind: "action", YON: "H", FIN: "E", SAT: "E", row: "Alıcı ekle/çıkar/sırala, mülkiyet payı, Daire Özellikleri" },
  { key: "sale.edit", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Edit Satış Fiyatı, Komisyon, Liste Fiyatı, taksit, ek iş/ceza, daire değişikliği" },
  { key: "contract.manage", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Kur düzenle, para birimi değiştir, iptal, daire ekle/çıkar" },
  { key: "contract.salesRep.edit", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Güncel Satış Temsilcisi ekle/çıkar" },
  { key: "contract.word.generate", kind: "action", YON: "H", FIN: "E", SAT: "E", row: "Word sözleşme oluştur" },
  { key: "contract.download", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Üretilmiş / imzalı sözleşme indir" },
  { key: "contract.signed.upload", kind: "action", YON: "H", FIN: "E", SAT: "E", row: "İmzalı sözleşme yükle" },
  { key: "contract.musteriFisi", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Müşteri Fişi PDF (+ /musteri-fisi)" },
  { key: "sale.import", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Excel ile satış içe aktar + şablon" },

  // PARA
  { key: "payment.write", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Tahsilat, Komisyon ödemesi, Ek iş tahsilatı" },
  { key: "payment.quickCollection", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Hızlı Tahsilat Girişi + arama Tahsilat düğmesi" },
  { key: "expense.write", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Masraf kalemi ekle/sil" },

  // MÜŞTERİ
  { key: "customer.view", kind: "view", YON: "O", FIN: "E", SAT: "E", row: "Müşteri liste + kart" },
  { key: "customer.write", kind: "action", YON: "H", FIN: "E", SAT: "E", row: "Müşteri oluştur, düzenle, fotoğraf/pasaport yükle" },
  { key: "customer.passport.download", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Pasaport PDF indir" },

  // PROJE / DAİRE / ACENTE
  { key: "definitions.view", kind: "view", YON: "O", FIN: "E", SAT: "O", row: "Liste ve kartlar" },
  { key: "definitions.write", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Oluştur/düzenle Proje, Daire, Acente; plan, banka, ofis, imza sirküleri" },
  { key: "definitions.delete", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Sil (proje, daire, acente)" },
  { key: "definitions.import", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Daire toplu ekle, Excel içe aktar + şablon" },
  { key: "definitions.exportList", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Daireler / Acenteler Excel ve PDF" },
  { key: "agent.fisi", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Acente Fişi PDF" },

  // NOTLAR
  { key: "note.add", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "NOT ekle (tüm kartlar)" },

  // FİRMA VE DİĞER
  { key: "company.view", kind: "view", YON: "O", FIN: "E", SAT: "H", row: "Firma Bilgileri görüntüle" },
  { key: "company.edit", kind: "action", YON: "H", FIN: "E", SAT: "H", row: "Firma Bilgileri düzenle, banka, logo, Word şablonu" },
  { key: "search.use", kind: "action", YON: "E", FIN: "E", SAT: "E", row: "Arama çubuğu" },
];

const allowed = (kind: Row["kind"], l: Letter) => (kind === "view" ? l !== "H" : l === "E");

console.log("matris ↔ harita:");
test("haritadaki anahtar kümesi = matris anahtar kümesi (eksik/fazla yok)", () => {
  assert.deepEqual([...PERMISSION_KEYS].sort(), MATRIX.map((r) => r.key).sort());
});
test("matriste yinelenen anahtar yok", () => {
  assert.equal(new Set(MATRIX.map((r) => r.key)).size, MATRIX.length);
});

const mismatches: string[] = [];
for (const r of MATRIX) {
  for (const [role, letter] of [["YONETICI", r.YON], ["FINANS", r.FIN], ["SATIS", r.SAT]] as const) {
    const expected = allowed(r.kind, letter);
    const actual = can(role, r.key as PermissionKey);
    if (expected !== actual) mismatches.push(`${r.key} × ${role}: beklenen ${expected} (${letter}), harita ${actual}  [${r.row}]`);
  }
}
test(`rol × anahtar tablosu (${MATRIX.length} × 3 = ${MATRIX.length * 3} hücre) birebir`, () => {
  assert.deepEqual(mismatches, []);
});

console.log("rol ilkeleri (matristen):");
test("YONETICI'nin tek yazma işlemi not.add (görüntüleme/indirme/dışa aktarma dışında)", () => {
  const readish = new Set<string>([
    "dashboard.view", "reports.view", "reports.export", "auditLog.view", "contract.view",
    "sale.exportExcel", "contract.download", "contract.musteriFisi", "customer.view",
    "customer.passport.download", "definitions.view", "definitions.exportList", "agent.fisi",
    "company.view", "search.use",
  ]);
  const yonWrites = PERMISSION_KEYS.filter((k) => can("YONETICI", k) && !readish.has(k));
  assert.deepEqual(yonWrites, ["note.add"]);
});
test("FINANS her anahtara sahip (yetenek kaybı yok)", () => {
  assert.deepEqual(PERMISSION_KEYS.filter((k) => !can("FINANS", k)), []);
});

console.log("can():");
test("bilinmeyen / boş rol → false", () => {
  assert.equal(can("ADMIN", "contract.view"), false);
  assert.equal(can(undefined, "contract.view"), false);
  assert.equal(can(null, "contract.view"), false);
  assert.equal(can("", "contract.view"), false);
});
test("liste: herhangi biri yeterli (kur önizlemesi sihirbaz + mevcut sözleşme)", () => {
  assert.equal(can("SATIS", ["sale.create", "contract.manage"]), true);
  assert.equal(can("FINANS", ["sale.create", "contract.manage"]), true);
  assert.equal(can("YONETICI", ["sale.create", "contract.manage"]), false);
  assert.equal(can("SATIS", ["contract.manage"]), false);
  assert.equal(can("SATIS", []), false);
});
test("harita değerleri yalnız geçerli roller", () => {
  for (const roles of Object.values(PERMISSIONS)) {
    for (const r of roles) assert.ok(["YONETICI", "FINANS", "SATIS"].includes(r));
  }
});

console.log("ana sayfa + sayfa kuralları:");
test("homeFor: SATIS → /satislar (Sözleşmeler), YONETICI/FINANS → /", () => {
  assert.equal(homeFor("SATIS"), "/satislar");
  assert.equal(homeFor("YONETICI"), "/");
  assert.equal(homeFor("FINANS"), "/");
});
test("SATIS ana sayfası SATIS için açık (yönlendirme döngüsü yok)", () => {
  assert.equal(pagePermissionFor(homeFor("SATIS")), null);
  assert.equal(can("SATIS", "contract.view"), true);
});
test("YONETICI/FINANS ana sayfası kendileri için açık", () => {
  for (const role of ["YONETICI", "FINANS"]) {
    const key = pagePermissionFor(homeFor(role));
    assert.ok(key === null || can(role, key), role);
  }
});
test("SATIS için H sayfalar yasak", () => {
  for (const p of ["/", "/raporlar/satis", "/raporlar/emlakcilar/abc", "/log-kayitlari", "/tanimlar/firma-ayarlari"]) {
    const key = pagePermissionFor(p);
    assert.ok(key, p);
    assert.equal(can("SATIS", key), false, p);
  }
});
test("YONETICI için oluşturma/içe aktarma sayfaları yasak", () => {
  for (const p of ["/satislar/yeni", "/satislar/ice-aktar", "/tanimlar/daireler/ice-aktar"]) {
    const key = pagePermissionFor(p);
    assert.ok(key, p);
    assert.equal(can("YONETICI", key), false, p);
  }
});
test("önek eşleşmesi kelime sınırında (/raporlarX eşleşmez), '/' yalnız tam eşleşir", () => {
  assert.equal(pagePermissionFor("/raporlarX"), null);
  assert.equal(pagePermissionFor("/satislar"), null);
  assert.equal(pagePermissionFor("/sozlesmeler/abc"), null);
  assert.equal(pagePermissionFor("/"), "dashboard.view");
});

console.log(`\n${passed} test geçti.`);
