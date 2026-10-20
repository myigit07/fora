// PDF metin katmanı testi: beş PDF türünü (Müşteri Fişi, Acente Fişi, Daireler,
// Acenteler, rapor PDF'i) gerçek belge bileşenleriyle üretir ve `pdftotext -enc
// UTF-8` çıktısında beklenen metinleri (Türkçe adlar, tutarlar, sözleşme no,
// "Gecikmiş Borç", "Müsait", "FİYAT BİLGİLERİ" …) arar; noktasız büyük harf
// başlıklar ("FIYAT", "KOMISYON" …) yasaktır. Run with `npm run test:pdf-text` (tsx).
//
// Neden birden çok SIRA ve her sıra AYRI süreçte: fontkit glif önbelleği süreç
// boyunca paylaşılır; harf kaybı belgelerin üretim sırasına bağlıydı (örn.
// Acenteler → Daireler'de "Müsait" → "Müait", Müşteri Fişi'nde S/G/N/F kaybı).
// Bu yüzden her sıra temiz bir süreçte, rotalar gibi `ensurePdfFontsReady()`
// beklendikten sonra çalışır. Kendi kendini doğrulama: `PDF_TEXT_NO_WARMUP=1`
// ile ısıtma atlanır → test (düzeltme öncesi davranış) başarısız olmalıdır.
//
// Gereksinim: `pdftotext` (poppler) PATH'te olmalı — yoksa test açık hatayla durur.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { ensurePdfFontsReady } from "../src/lib/pdf/fonts";
import { ContractFisiDocument, type ContractFisiData } from "../src/lib/pdf/sozlesme-fisi-document";
import { AcenteFisiDocument } from "../src/lib/pdf/acente-fisi-document";
import { DaireListDocument } from "../src/lib/pdf/daireler-document";
import { EmlakciListDocument } from "../src/lib/pdf/emlakcilar-document";
import { ReportPdfDocument } from "../src/lib/pdf/report-pdf-document";

const d = new Date("2026-09-15T00:00:00+03:00");
const company = { name: "Örnek İnşaat A.Ş.", logo: null };

// Tek daireli DAIRE_BAZLI fiş (staging 2026-0004 benzeri: S harfi düşüyordu).
function singleFis(buyer: string, projectName: string, contractNumber: string): ContractFisiData {
  return {
    company, contractNumber, contractDate: d, paymentEntryMode: "DAIRE_BAZLI",
    currency: "EUR", eurRate: 1, rateInfo: null, buyers: [{ name: buyer }],
    apartments: [{
      projectName, unitNo: "A-1", type: "1+1", floor: 1, areaM2: "55", orientation: "Kuzey", status: "AKTIF",
      salePriceEur: 76500, penaltyEur: 0, extraWorksAmountEur: 0, extraWorksCollected: 0, extraWorksRemaining: 0,
      collected: 23500, remaining: 53000, overpayment: 0,
      installments: [
        { installmentNo: 1, dueDate: d, amountEur: 23500, remaining: 0, status: "ODENDI" },
        { installmentNo: 2, dueDate: new Date("2026-12-15T00:00:00+03:00"), amountEur: 53000, remaining: 53000, status: "BEKLIYOR" },
      ],
      collections: [{
        collectionDate: d, amountEur: 23500, contractAmount: 23500, originalAmount: 23500, originalCurrency: "EUR",
        exchangeRate: null, exchangeRateType: "MERKEZ_BANKASI", paymentMethod: "BANKA",
      }],
    }],
    totals: { sale: 76500, penalty: 0, extraWorks: 0, collected: 23500, remaining: 53000 },
    sharedInstallments: [], sharedCollections: [], sharedOverpayment: 0, generatedAt: d,
  };
}

// İki daireli ORTAK fiş (staging 2026-0001 benzeri: F/G kaybı görülmüştü).
const ortakFis: ContractFisiData = {
  company, contractNumber: "2026-0001", contractDate: d, paymentEntryMode: "ORTAK",
  currency: "EUR", eurRate: 1, rateInfo: null, buyers: [{ name: "Gökhan Fırat Şahin" }, { name: "Ayşe Çiğdem Öztürk" }],
  apartments: (["A1", "A2"] as const).map((unitNo, i) => ({
    projectName: "Deniz Manzara Residence", unitNo, type: i ? "3+1" : "2+1", floor: 1, areaM2: i ? "125" : "95.5",
    orientation: i ? "Kuzey" : "Güney", status: "AKTIF" as const,
    salePriceEur: i ? 278000 : 185000, penaltyEur: 0, extraWorksAmountEur: 0, extraWorksCollected: 0, extraWorksRemaining: 0,
    collected: 0, remaining: 0, overpayment: 0, installments: [], collections: [],
  })),
  totals: { sale: 463000, penalty: 0, extraWorks: 0, collected: 250000, remaining: 213000 },
  sharedInstallments: [{ no: 1, dueDate: d, amountEur: 463000, remaining: 213000, status: "KISMI_ODENDI_GECIKMIS" }],
  sharedCollections: [{
    collectionDate: d, amountEur: 250000, contractAmount: 250000, originalAmount: 250000, originalCurrency: "EUR",
    exchangeRate: null, exchangeRateType: "MERKEZ_BANKASI", paymentMethod: "BANKA",
  }],
  sharedOverpayment: 0, generatedAt: d,
};

// Long variants (> 12 pages): with @react-pdf 4.5.1 (#3416 / #3452) a relative
// lineHeight inherited by the report's `fixed` footer crashed long reports
// ("unsupported number") and hid the footer + `render` page number on every page.
// `minPages` and `perPage` (a footer string that must appear on EVERY page) catch
// a regression.
const many = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
function longFis(): ContractFisiData {
  const base = singleFis("Uzun Belge Alıcısı", "Deniz Manzara Residence", "2026-0900");
  return {
    ...base,
    apartments: many(5, (a) => ({
      ...base.apartments[0], unitNo: `L-${a + 1}`, salePriceEur: 100000, collected: 0, remaining: 100000,
      installments: many(200, (i) => ({ installmentNo: i + 1, dueDate: new Date(Date.UTC(2027, 0, 1 + i * 7)), amountEur: 500, remaining: 500, status: "BEKLIYOR" as const })),
      collections: [],
    })),
    totals: { sale: 500000, penalty: 0, extraWorks: 0, collected: 0, remaining: 500000 },
  };
}

type Doc = { el: () => Parameters<typeof renderToBuffer>[0]; expect: string[]; minPages?: number; perPage?: string };
const DOCS: Record<string, Doc> = {
  // Müşteri Fişi — tek daire
  F: {
    el: () => ContractFisiDocument({ data: singleFis("Mehmethan YİĞİT", "Yiğit Suites", "2026-0004") }),
    expect: ["Mehmethan YİĞİT", "Yiğit Suites — Daire A-1", "Kuzey", "Satış Fiyatı", "€ 76.500", "Tahsil Edilen",
      "€ 23.500", "Kalan Borç", "€ 53.000", "Gecikmiş Borç", "NO", "VADE", "Sözleşme No: 2026-0004", "Örnek İnşaat A.Ş.",
      // Büyük harf başlıklar (trUp — i → İ)
      "ALICI", "DAİRE DETAYLARI", "FİYAT BİLGİLERİ", "TAHSİLAT", "TAKSİT PLANI", "TARİH", "TUTAR", "TÜR"],
  },
  // Müşteri Fişi — ORTAK, iki daire
  O: {
    el: () => ContractFisiDocument({ data: ortakFis }),
    expect: ["Gökhan Fırat Şahin", "Ayşe Çiğdem Öztürk", "Deniz Manzara Residence — Daire A1", "Güney", "Kuzey",
      "€ 185.000", "€ 278.000", "€ 463.000", "€ 250.000", "€ 213.000", "Kısmi/Gecikmiş", "Sözleşme No: 2026-0001",
      "DAİRELER — GENEL BAKIŞ", "ÖDEME PLANI", "TAHSİLATLAR", "FİYAT BİLGİLERİ"],
  },
  // Acente Fişi
  A: {
    el: () => AcenteFisiDocument({ data: {
      company,
      agent: { firmName: "YLMZ Emlak", name: "Cemal Yılmaz", taxNo: "1234567890", phone: "+90 544 222 11 11", email: "x@y.com", legalAddress: "Muratpaşa, Antalya" },
      firmaSignatureName: "Örnek İnşaat A.Ş.", acenteSignatureName: "Cemal Yılmaz", generatedAt: d,
      sales: [{
        projectName: "Deniz Manzara Residence", unitNo: "A-12", contractDate: d, customerName: "Gökhan Fırat Şahin", apartmentType: "3+1",
        salePriceEur: 280000, collectedEur: 50000, overdueEur: 0, remainingCollectionEur: 230000, commissionAmountEur: 20000,
        commissionRate: 0.0714, commissionPaidEur: 7650, commissionRemainingEur: 12350, currency: "EUR", salePrice: 280000,
        collected: 50000, overdue: 0, remainingCollection: 230000, commissionAmount: 20000, commissionPaid: 7650, commissionRemaining: 12350,
      }],
      payments: [{
        paymentDate: d, projectName: "Deniz Manzara Residence", unitNo: "A-12", customerName: "Gökhan Fırat Şahin",
        originalAmount: 7650, originalCurrency: "EUR", amountEur: 7650, paymentMethod: "BANKA", cancelled: false,
      }],
      paymentFilterNote: null,
    } }),
    expect: ["Cemal Yılmaz", "YLMZ Emlak", "Gökhan Fırat Şahin", "Deniz Manzara Residence", "€ 280.000", "€ 20.000", "€ 7.650", "€ 12.350",
      "ACENTE BİLGİLENDİRME FORMU", "ACENTE BİLGİLERİ", "SATIŞ BİLGİLERİ", "KOMİSYON ÖDEMELERİ"],
  },
  // Daireler (proje listesi)
  D: {
    el: () => DaireListDocument({ data: {
      companyName: "Örnek İnşaat A.Ş.", projectName: "Deniz Manzara Residence", generatedAt: d,
      apartments: [
        { unitNo: "A-12", floor: 3, type: "3+1", orientation: "Güney", areaM2: "145", listPrice: 300000, listPriceCurrency: "EUR", status: "MUSAIT" },
        { unitNo: "B-4", floor: 2, type: "2+1", orientation: "Kuzeydoğu", areaM2: "98", listPrice: null, listPriceCurrency: "EUR", status: "SATILDI" },
      ],
    } }),
    expect: ["Deniz Manzara Residence", "Güney", "Kuzeydoğu", "€ 300.000", "Müsait", "Satıldı"],
  },
  // Acenteler (liste)
  E: {
    el: () => EmlakciListDocument({ data: {
      companyName: "Örnek İnşaat A.Ş.", generatedAt: d,
      agents: [
        { name: "Cemal Yılmaz", firmName: "YLMZ Emlak", phone: "+90 544 222 11 11", email: "x@y.com" },
        { name: "Selin Demir", firmName: "Şişli Gayrimenkul", phone: null, email: null },
      ],
    } }),
    expect: ["Cemal Yılmaz", "YLMZ Emlak", "+90 544 222 11 11", "Selin Demir", "Şişli Gayrimenkul"],
  },
  // Rapor PDF'i
  R: {
    el: () => ReportPdfDocument({ company, model: {
      title: "Acente Raporu",
      sections: [{
        heading: "Acente Bazlı Komisyon",
        kpis: [{ label: "Ödenen Komisyon", value: "€ 7.650" }, { label: "Kalan Komisyon", value: "€ 12.350" }],
        table: {
          columns: [{ header: "Acente" }, { header: "Müşteri" }, { header: "Tutar", align: "right" }],
          rows: [["Cemal Yılmaz", "Gökhan Fırat Şahin", "€ 20.000"], ["Selin Demir", "Ayşe Çiğdem Öztürk", "€ 12.500"]],
        },
      }],
    } }),
    expect: ["Acente Bazlı Komisyon", "€ 7.650", "€ 12.350", "Cemal Yılmaz", "Gökhan Fırat Şahin", "Ayşe Çiğdem Öztürk", "€ 20.000",
      "ACENTE RAPORU", "ÖDENEN KOMİSYON", "KALAN KOMİSYON", "Sayfa 1 / 1"],
    perPage: "Oluşturulma:",
  },
  // --- Long variants (> 12 pages) ---
  RL: {
    el: () => ReportPdfDocument({ company, model: {
      title: "Uzun Rapor",
      sections: [{
        heading: "Sözleşmeler",
        table: {
          columns: many(8, (c) => ({ header: `Sütun ${c + 1}` })),
          rows: many(600, (r) => many(8, (c) => (c === 0 ? `Satır ${r + 1}` : `€ ${r * c}`))),
          totalRow: many(8, (c) => (c === 0 ? "TOPLAM" : "")),
        },
      }],
    } }),
    expect: ["Satır 1", "Satır 600", "TOPLAM"], minPages: 13, perPage: "Oluşturulma:",
  },
  FL: {
    el: () => ContractFisiDocument({ data: longFis() }),
    expect: ["Uzun Belge Alıcısı", "Daire L-5"], minPages: 13, perPage: "Sözleşme No: 2026-0900",
  },
  AL: {
    el: () => AcenteFisiDocument({ data: {
      company,
      agent: { firmName: "Uzun Emlak", name: "Uzun Acente", taxNo: null, phone: null, email: null, legalAddress: null },
      firmaSignatureName: "Örnek İnşaat A.Ş.", acenteSignatureName: "Uzun Acente", generatedAt: d,
      sales: many(400, (i) => ({
        projectName: "Deniz Manzara Residence", unitNo: `U-${i + 1}`, contractDate: d, customerName: `Alıcı ${i + 1}`, apartmentType: "2+1",
        salePriceEur: 100000, collectedEur: 0, overdueEur: 0, remainingCollectionEur: 100000, commissionAmountEur: 3000,
        commissionRate: 0.03, commissionPaidEur: 0, commissionRemainingEur: 3000, currency: "EUR", salePrice: 100000,
        collected: 0, overdue: 0, remainingCollection: 100000, commissionAmount: 3000, commissionPaid: 0, commissionRemaining: 3000,
      })),
      payments: [], paymentFilterNote: null,
    } }),
    expect: ["Uzun Acente", "U-1", "U-400"], minPages: 13, perPage: "Oluşturulma Tarihi",
  },
  DL: {
    el: () => DaireListDocument({ data: {
      companyName: "Örnek İnşaat A.Ş.", projectName: "Uzun Proje", generatedAt: d,
      apartments: many(500, (i) => ({ unitNo: `D-${i + 1}`, floor: 1 + (i % 20), type: "2+1", orientation: "Güney", areaM2: "95", listPrice: 100000, listPriceCurrency: "EUR", status: "MUSAIT" as const })),
    } }),
    expect: ["D-1", "D-500", "Müsait"], minPages: 13,
  },
  EL: {
    el: () => EmlakciListDocument({ data: {
      companyName: "Örnek İnşaat A.Ş.", generatedAt: d,
      agents: many(700, (i) => ({ name: `Acente Sahibi ${i + 1}`, firmName: `Firma ${i + 1}`, phone: null, email: null })),
    } }),
    expect: ["Acente Sahibi 1", "Acente Sahibi 700"], minPages: 13,
  },
};

// Üretim sıraları. İlk ikisi düzeltme öncesi hatayı üreten sıralar
// (fiş ilk belge → S kaybı; Acenteler → Daireler → "Müsait" kaybı).
const ORDERS = ["F,O", "E,D", "A,F,O", "O,F,E,D,A,R,F,O,D", "R,A,E,D,O,F,F,O", "RL,FL,AL,DL,EL"];

// Yerel ayarsız büyük harf (textTransform: "uppercase") izleri: i → I. Hiçbir
// PDF'te bulunmamalı (doğrusu FİYAT, BİLGİLERİ, TAKSİT, TAHSİLAT, DAİRE, KOMİSYON …).
const FORBIDDEN = ["FIYAT", "BILGI", "TAKSIT", "TAHSILAT", "DAIRE", "KOMISYON", "TARIH"];

function textOf(file: string): string {
  return execFileSync("pdftotext", ["-enc", "UTF-8", "-layout", file, "-"], { encoding: "utf8" });
}

// Alt süreç: tek bir sırayı temiz bir süreçte üretir; eksik metin → non-zero.
async function runOrder(order: string) {
  if (process.env.PDF_TEXT_NO_WARMUP !== "1") await ensurePdfFontsReady();
  const dir = mkdtempSync(path.join(tmpdir(), "fora-pdf-text-"));
  const failures: string[] = [];
  try {
    for (const [i, key] of order.split(",").entries()) {
      const file = path.join(dir, `${i + 1}-${key}.pdf`);
      try {
        writeFileSync(file, await renderToBuffer(DOCS[key].el()));
      } catch (e) {
        failures.push(`${i + 1}. ${key}: render hatası ${(e as Error).message.slice(0, 80)}`);
        continue;
      }
      const text = textOf(file);
      const missing = DOCS[key].expect.filter((e) => !text.includes(e));
      const forbidden = FORBIDDEN.filter((f) => text.includes(f));
      if (forbidden.length) failures.push(`${i + 1}. ${key}: noktasız büyük harf ${JSON.stringify(forbidden)}`);
      if (missing.length) failures.push(`${i + 1}. ${key}: eksik ${JSON.stringify(missing)}`);
      // pdftotext separates pages with \f.
      const pages = text.split("\f").filter((p) => p.trim()).length;
      const { minPages, perPage } = DOCS[key];
      if (minPages && pages < minPages) failures.push(`${i + 1}. ${key}: ${pages} sayfa (< ${minPages})`);
      if (perPage) {
        const found = text.split(perPage).length - 1;
        if (found !== pages) failures.push(`${i + 1}. ${key}: "${perPage}" ${found}/${pages} sayfada`);
      }
      if (key === "RL" && !text.includes(`Sayfa ${pages} / ${pages}`)) failures.push(`${i + 1}. ${key}: son sayfa numarası yok`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
}

function main() {
  if (spawnSync("pdftotext", ["-v"], { stdio: "ignore" }).error) {
    throw new Error("pdftotext bulunamadı — poppler-utils kurun (Git for Windows: /mingw64/bin/pdftotext).");
  }
  let passed = 0;
  const failed: string[] = [];
  for (const order of ORDERS) {
    const r = spawnSync(process.execPath, [...process.execArgv, __filename, "--order", order], { encoding: "utf8" });
    if (r.status === 0) {
      passed += 1;
      console.log(`  ✓ sıra ${order}`);
    } else {
      failed.push(order);
      console.log(`  ✗ sıra ${order}\n${(r.stderr || r.stdout).trim().replace(/^/gm, "      ")}`);
    }
  }
  assert.equal(failed.length, 0, `${failed.length} sıra başarısız: ${failed.join(" | ")}`);
  console.log(`\n${passed} sıra geçti.`);
}

const orderArg = process.argv.indexOf("--order");
if (orderArg !== -1) void runOrder(process.argv[orderArg + 1]);
else main();
