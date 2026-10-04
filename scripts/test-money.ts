// Standalone unit tests for the multi-currency money module (src/lib/money).
// No jest/vitest in this repo — run with `npm run test:money` (tsx). Any failing
// assertion throws and the process exits non-zero.
//
// Every expected value below was computed BY HAND (shown in the comments), not
// by re-running the formula under test.
import assert from "node:assert/strict";
import { paymentRateNote } from "../src/lib/format";
import {
  toEur,
  contractEurShares,
  contractEurTotal,
  deriveManualRate,
  resolvePaymentAmounts,
  fxDiff,
  formatMoney,
  formatRate,
  currencySymbol,
  formatContractRateInfo,
  formatMoneyPairText,
} from "../src/lib/money";
import { tahsilatEklendi, yeniSatis } from "../src/lib/notification-templates";
import { computeAuditChanges } from "../src/lib/audit-log-display";
import {
  buildBundledContractTemplateData,
  buildContractTemplateData,
  type ContractSaleInput,
} from "../src/lib/contract/fill";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// Deterministic PRNG (mulberry32) for the property checks — reproducible runs.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const cents = (x: number) => Math.round(x * 100);

console.log("toEur:");

test("EUR (kur 1) → tutar aynen (eski davranış)", () => {
  assert.equal(toEur(250_000, 1), 250_000);
  assert.equal(toEur(1234.56, 1), 1234.56);
});

test("USD sözleşme: 125.000 × 0,92 = 115.000", () => {
  assert.equal(toEur(125_000, 0.92), 115_000);
});

test("kuruşa yuvarlar: 1.000 TRY × 0,0243 = 24,30", () => {
  assert.equal(toEur(1000, 0.0243), 24.3);
  // 333,33 × 0,9 = 299,997 → 300,00
  assert.equal(toEur(333.33, 0.9), 300);
});

test("geçersiz kur hata verir", () => {
  assert.throws(() => toEur(100, 0));
  assert.throws(() => toEur(100, -1));
  assert.throws(() => toEur(100, Number.NaN));
});

console.log("contractEurShares / contractEurTotal:");

test("EUR sözleşme: paylar = fiyatlar (birebir)", () => {
  const shares = contractEurShares(
    [
      { id: "a", price: 250_000 },
      { id: "b", price: 180_000.5 },
    ],
    1
  );
  assert.deepEqual(shares, [
    { id: "a", amountEur: 250_000 },
    { id: "b", amountEur: 180_000.5 },
  ]);
});

test("TRY manuel: 3.000.000 + 2.000.000 TRY, EUR 100.000 → 60.000 / 40.000", () => {
  // r = 100.000 / 5.000.000 = 0,02
  const r = deriveManualRate(100_000, 5_000_000);
  assert.equal(r, 0.02);
  assert.deepEqual(
    contractEurShares(
      [
        { id: "a", price: 3_000_000 },
        { id: "b", price: 2_000_000 },
      ],
      r
    ),
    [
      { id: "a", amountEur: 60_000 },
      { id: "b", amountEur: 40_000 },
    ]
  );
});

test("yuvarlama: 3 × 1.000.000 TRY, EUR 100.000 → 33.333,34 + 33.333,33 + 33.333,33", () => {
  // 100.000 / 3 = 33.333,333… → her biri 3.333.333 kuruş, toplam 9.999.999,
  // kalan 1 kuruş eşit kalıntıda en düşük indekse (a).
  const r = deriveManualRate(100_000, 3_000_000);
  const shares = contractEurShares(
    [
      { id: "a", price: 1_000_000 },
      { id: "b", price: 1_000_000 },
      { id: "c", price: 1_000_000 },
    ],
    r
  );
  assert.deepEqual(
    shares.map((s) => s.amountEur),
    [33_333.34, 33_333.33, 33_333.33]
  );
  assert.equal(cents(shares.reduce((s, x) => s + x.amountEur, 0)), 10_000_000);
});

test("iptal edilen daire ağırlıkta kalır → diğer payların değeri değişmez", () => {
  // Çağıran iptaller DAHİL tüm daireleri verir; iptal durumu payları etkilemez.
  const r = 0.9;
  const all = [
    { id: "a", price: 100_000 },
    { id: "b", price: 50_000 }, // iptal edilmiş olsun
  ];
  const shares = contractEurShares(all, r);
  // 150.000 × 0,9 = 135.000 → 90.000 / 45.000
  assert.deepEqual(shares, [
    { id: "a", amountEur: 90_000 },
    { id: "b", amountEur: 45_000 },
  ]);
});

test("özellik: manuel kur için Σ pay === girilen EUR ve round(Σ fiyat × kur) === EUR (2.000 rastgele)", () => {
  const rand = rng(20260928);
  for (let i = 0; i < 2000; i++) {
    const n = 1 + Math.floor(rand() * 6);
    const sales = Array.from({ length: n }, (_, k) => ({
      id: String(k),
      // 10.000,00 .. 50.000.000,00 (TRY ölçeğinde bile)
      price: Math.round((10_000 + rand() * 50_000_000) * 100) / 100,
    }));
    const contractTotal = sales.reduce((s, x) => s + x.price, 0);
    const eurTotal = Math.round((1_000 + rand() * 2_000_000) * 100) / 100;
    const r = deriveManualRate(eurTotal, contractTotal);
    assert.equal(
      cents(contractEurTotal(sales.map((s) => s.price), r)),
      cents(eurTotal),
      `toplam tutmadı (#${i})`
    );
    const shares = contractEurShares(sales, r);
    assert.equal(
      shares.reduce((s, x) => s + cents(x.amountEur), 0),
      cents(eurTotal),
      `paylar toplamı tutmadı (#${i})`
    );
  }
});

test("deriveManualRate geçersiz girdide hata verir", () => {
  assert.throws(() => deriveManualRate(100, 0));
  assert.throws(() => deriveManualRate(0, 100));
});

console.log("resolvePaymentAmounts:");

test("EUR ödeme, EUR sözleşme → her şey 1:1 (eski davranış)", () => {
  assert.deepEqual(
    resolvePaymentAmounts({
      originalAmount: 250_000,
      originalCurrency: "EUR",
      contractCurrency: "EUR",
      mode: "MERKEZ_BANKASI",
      dailyEurRates: { original: null, contract: null },
    }),
    {
      contractAmount: 250_000,
      amountEur: 250_000,
      exchangeRate: 1,
      contractRate: 1,
      exchangeRateType: "MERKEZ_BANKASI",
      eurFromContractRate: false,
    }
  );
});

test("TRY ödeme, USD sözleşme, OTOMATİK: 45.000 TRY → 1.250 USD, 1.125 EUR", () => {
  // TRY→EUR 0,025 (1 EUR = 40 TRY), USD→EUR 0,9 → USDTRY = 0,9 / 0,025 = 36
  // sözleşme karşılığı = 45.000 ÷ 36 = 1.250 USD; EUR = 45.000 × 0,025 = 1.125
  const r = resolvePaymentAmounts({
    originalAmount: 45_000,
    originalCurrency: "TRY",
    contractCurrency: "USD",
    mode: "MERKEZ_BANKASI",
    dailyEurRates: { original: 0.025, contract: 0.9 },
  });
  assert.equal(r.contractAmount, 1250);
  assert.equal(r.amountEur, 1125);
  assert.equal(r.exchangeRate, 0.025);
  assert.equal(r.exchangeRateType, "MERKEZ_BANKASI");
});

test("Manuel Karşılık, EUR sözleşme: 55.000 TRY, karşılık 1.000 → borçtan 1.000 €, EUR 1.000 (kur farkı 0)", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 55_000,
    originalCurrency: "TRY",
    contractCurrency: "EUR",
    mode: "MANUEL",
    dailyEurRates: { original: 0.0181546, contract: 1 }, // TCMB kuru KULLANILMAZ
    manualContractAmount: 1000,
  });
  assert.equal(r.contractAmount, 1000);
  assert.equal(r.amountEur, 1000);
  assert.equal(r.exchangeRate, 1000 / 55_000);
  assert.equal(r.contractRate, 1000 / 55_000);
  assert.equal(r.exchangeRateType, "MANUEL");
  assert.equal(r.eurFromContractRate, false);
  assert.equal(fxDiff(r.amountEur, r.contractAmount, 1), 0);
});

test("Manuel Karşılık, EUR sözleşme: TCMB yokken de çalışır (EUR değeri girilen tutar)", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 55_000,
    originalCurrency: "TRY",
    contractCurrency: "EUR",
    mode: "MANUEL",
    dailyEurRates: { original: null, contract: null },
    manualContractAmount: 1000,
  });
  assert.equal(r.amountEur, 1000);
  assert.equal(r.eurFromContractRate, false);
});

test("Manuel Karşılık, USD sözleşme: karşılık 1.260 USD borçtan düşer; EUR = 1.260 × günün USD kuru 0,9 = 1.134", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 45_000,
    originalCurrency: "TRY",
    contractCurrency: "USD",
    mode: "MANUEL",
    dailyEurRates: { original: 0.025, contract: 0.9 },
    manualContractAmount: 1260,
  });
  assert.equal(r.contractAmount, 1260);
  assert.equal(r.amountEur, 1134);
  assert.equal(r.contractRate, 1260 / 45_000);
  assert.equal(r.exchangeRate, 1134 / 45_000);
  assert.equal(r.exchangeRateType, "MANUEL");
  assert.equal(r.eurFromContractRate, false);
});

test("Manuel Karşılık, USD sözleşme, TCMB yok: EUR sözleşmenin kilitli kuruyla (0,92), borç değişmez", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 45_000,
    originalCurrency: "TRY",
    contractCurrency: "USD",
    mode: "MANUEL",
    dailyEurRates: { original: null, contract: null },
    manualContractAmount: 1260,
    contractLockedEurRate: 0.92,
  });
  assert.equal(r.contractAmount, 1260);
  assert.equal(r.amountEur, 1159.2);
  assert.equal(r.eurFromContractRate, true);
  // kilitli kur da yoksa açıklayıcı hata
  assert.throws(
    () =>
      resolvePaymentAmounts({
        originalAmount: 45_000,
        originalCurrency: "TRY",
        contractCurrency: "USD",
        mode: "MANUEL",
        dailyEurRates: { original: null, contract: null },
        manualContractAmount: 1260,
      }),
    /sözleşme kuru bulunamadı/
  );
});

test("Manuel Karşılık, EUR ödeme + USD sözleşme: EUR ödenen tutarın kendisi", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 1000,
    originalCurrency: "EUR",
    contractCurrency: "USD",
    mode: "MANUEL",
    dailyEurRates: { original: 1, contract: 0.9 },
    manualContractAmount: 1150,
  });
  assert.equal(r.contractAmount, 1150);
  assert.equal(r.amountEur, 1000);
  assert.equal(r.exchangeRate, 1);
});

test("Manuel Karşılık: karşılık girilmezse sözleşme birimini söyleyen hata", () => {
  assert.throws(
    () =>
      resolvePaymentAmounts({
        originalAmount: 55_000,
        originalCurrency: "TRY",
        contractCurrency: "EUR",
        mode: "MANUEL",
        dailyEurRates: { original: 0.0181546, contract: 1 },
      }),
    /Manuel karşılığı sözleşme para biriminde \(EUR\)/
  );
});

test("USD ödeme, USD sözleşme → sözleşme karşılığı = tutar; EUR TCMB'den", () => {
  // 10.000 × 0,9 = 9.000 EUR
  const r = resolvePaymentAmounts({
    originalAmount: 10_000,
    originalCurrency: "USD",
    contractCurrency: "USD",
    mode: "MANUEL", // aynı birimde girilecek bir şey yok → MERKEZ_BANKASI kalır
    dailyEurRates: { original: 0.9, contract: 0.9 },
  });
  assert.equal(r.contractAmount, 10_000);
  assert.equal(r.amountEur, 9000);
  assert.equal(r.exchangeRateType, "MERKEZ_BANKASI");
});

test("EUR ödeme, TRY sözleşme, OTOMATİK: 1.000 EUR → 40.000 TRY", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 1000,
    originalCurrency: "EUR",
    contractCurrency: "TRY",
    mode: "MERKEZ_BANKASI",
    dailyEurRates: { original: null, contract: 0.025 },
  });
  assert.equal(r.contractAmount, 40_000);
  assert.equal(r.amountEur, 1000);
});

test("TCMB yok, TRY ödeme, EUR sözleşme: tek elle giriş iki alanı da doldurur (MANUEL)", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 40_000,
    originalCurrency: "TRY",
    contractCurrency: "EUR",
    mode: "MERKEZ_BANKASI",
    dailyEurRates: { original: null, contract: null },
    manualAmountEur: 990,
  });
  assert.equal(r.amountEur, 990);
  assert.equal(r.contractAmount, 990);
  assert.equal(r.exchangeRate, 990 / 40_000);
  assert.equal(r.exchangeRateType, "MANUEL");
});

test("TCMB yok, TRY ödeme, USD sözleşme: EUR ve sözleşme karşılığı ayrı ayrı istenir", () => {
  const base = {
    originalAmount: 45_000,
    originalCurrency: "TRY",
    contractCurrency: "USD",
    mode: "MERKEZ_BANKASI" as const,
    dailyEurRates: { original: null, contract: null },
  };
  assert.throws(() => resolvePaymentAmounts(base), /EUR karşılığını/);
  assert.throws(
    () => resolvePaymentAmounts({ ...base, manualAmountEur: 1100 }),
    /USD/
  );
  const r = resolvePaymentAmounts({ ...base, manualAmountEur: 1100, manualContractAmount: 1250 });
  assert.equal(r.amountEur, 1100);
  assert.equal(r.contractAmount, 1250);
  assert.equal(r.exchangeRateType, "MANUEL");
});

test("tutar pozitif olmalı", () => {
  assert.throws(() =>
    resolvePaymentAmounts({
      originalAmount: 0,
      originalCurrency: "EUR",
      contractCurrency: "EUR",
      mode: "MERKEZ_BANKASI",
      dailyEurRates: { original: null, contract: null },
    })
  );
});

console.log("fxDiff:");

test("zarar: TRY sözleşme kuru 0,03; 40.000 TRY ödeme günü 1.000 EUR → −200", () => {
  // sözleşme kuruyla 40.000 × 0,03 = 1.200; 1.000 − 1.200 = −200
  assert.equal(fxDiff(1000, 40_000, 0.03), -200);
});

test("kazanç: USD sözleşme kuru 0,9; 10.000 USD ödeme günü 9.200 EUR → +200", () => {
  assert.equal(fxDiff(9200, 10_000, 0.9), 200);
});

test("EUR sözleşme: kur farkı 0", () => {
  assert.equal(fxDiff(250_000, 250_000, 1), 0);
});

console.log("formatMoney / formatRate:");

test("EUR biçimi eski formatEUR ile birebir", () => {
  assert.equal(formatMoney(250_000), "€ 250.000");
  assert.equal(formatMoney("460000.4", "EUR"), "€ 460.000");
  assert.equal(formatMoney(0.5, "EUR"), "€ 1");
});

test("diğer birimler kodla", () => {
  assert.equal(formatMoney(125_000, "USD"), "125.000 USD");
  assert.equal(formatMoney(5_000_000, "TRY"), "5.000.000 TRY");
});

test("kur piyasa yönünde gösterilir", () => {
  assert.equal(formatRate(0.025, "TRY"), "1 EUR = 40,00 TRY");
  // 1 / 0,0242718… = 41,2000…
  assert.equal(formatRate(1 / 41.2, "TRY"), "1 EUR = 41,20 TRY");
  assert.equal(formatRate(1, "EUR"), null);
});

test("kuruşlu biçim (kur farkı)", () => {
  assert.equal(formatMoney(-2.43, "EUR", 2), "€ -2,43");
  assert.equal(formatMoney(1234.5, "TRY", 2), "1.234,50 TRY");
});

test("etiket sembolü: EUR → €, diğerleri kod", () => {
  assert.equal(currencySymbol("EUR"), "€");
  assert.equal(currencySymbol("USD"), "USD");
});

test("sözleşme kuru bilgisi: TCMB tarihli / Manuel / EUR yok", () => {
  assert.equal(
    formatContractRateInfo(1 / 41.2, "TRY", "MERKEZ_BANKASI", new Date("2026-09-28T00:00:00Z")),
    "1 EUR = 41,20 TRY · TCMB · 28.09.2026"
  );
  assert.equal(formatContractRateInfo(0.025, "TRY", "MANUEL", null), "1 EUR = 40,00 TRY · Manuel");
  assert.equal(formatContractRateInfo(1, "EUR", null, null), null);
});

test("PDF satır metni: EUR dışında alt satırda parantez, aynı birimde tek tutar", () => {
  assert.equal(formatMoneyPairText(100_000, "EUR", 4_800_000, "TRY"), "€ 100.000\n(4.800.000 TRY)");
  assert.equal(formatMoneyPairText(100_000, "EUR", 100_000, "EUR"), "€ 100.000");
  assert.equal(formatMoneyPairText(100_000, "EUR", null, "TRY"), "€ 100.000");
});

// ── 8c: WhatsApp / audit / Word — EUR metni birebir aynı, diğerleri sözleşme birimi ──

test("WhatsApp: EUR sözleşmede eski metin, USD'de sözleşme birimi + (EUR)", () => {
  const base = { project: "P", unit: "A1", customer: "C", method: "Banka", date: new Date(2026, 8, 29) };
  // EUR: manuel kurlu ödemede sözleşme tutarı (1800) EUR'dan (1797,57) farklı → EUR gösterilir.
  assert.match(
    tahsilatEklendi({ ...base, amount: 1800, currency: "EUR", amountEur: 1797.57 }),
    /Tutar: € 1\.798\n/
  );
  assert.match(
    tahsilatEklendi({ ...base, amount: 50_000, currency: "USD", amountEur: 43_951.27 }),
    /Tutar: 50\.000 USD \(€ 43\.951\)\n/
  );
  const sale = { project: "P", unit: "A1", type: "2+1", floor: 3, customer: "C", rep: null, date: new Date() };
  assert.match(yeniSatis({ ...sale, price: 250_000, currency: "EUR", priceEur: 250_000 }), /Fiyat: € 250\.000\n/);
  assert.match(
    yeniSatis({ ...sale, price: 120_000, currency: "USD", priceEur: 105_483.47 }),
    /Fiyat: 120\.000 USD \(€ 105\.483\)\n/
  );
});

test("Audit: _currency ile sözleşme birimi; eski/EUR kayıtlar değişmez", () => {
  const usd = computeAuditChanges(null, { salePrice: 120_000, amountEur: 43_951.27, _currency: "USD" });
  assert.deepEqual(
    usd.map((c) => [c.label, c.newValue]),
    [["Satış Fiyatı", "120.000 USD"], ["EUR Karşılığı", "€ 43.951"]] // _currency listelenmez
  );
  const legacy = computeAuditChanges(null, { salePriceEur: 250_000, salePrice: 250_000 });
  assert.deepEqual(legacy.map((c) => c.newValue), ["€ 250.000", "€ 250.000"]);
  const eur = computeAuditChanges(null, { contractAmount: 1800, _currency: "EUR" });
  assert.equal(eur[0].newValue, "€ 1.800");
  // Kur değişikliği logu: kaydın kendi currency'si; eurRate piyasa yönünde.
  const rate = computeAuditChanges(
    { currency: "USD", eurRate: 0.8790436005625879 },
    { currency: "USD", eurRate: 0.8 }
  );
  assert.deepEqual(rate.map((c) => [c.label, c.oldValue, c.newValue]), [
    ["Sözleşme Kuru", "1 EUR = 1,1376 USD", "1 EUR = 1,25 USD"],
  ]);
  // Daire liste fiyatı kendi birimiyle.
  const apt = computeAuditChanges(null, { listPrice: 95_000, listPriceCurrency: "TRY" });
  assert.equal(apt.find((c) => c.field === "listPrice")?.newValue, "95.000 TRY");
});

function contractSale(currency: string | undefined, salePrice: number, unitNo = "A1"): ContractSaleInput {
  return {
    salesChannel: "FIRMA_DIREKT",
    salePrice,
    deliveryDelayPenalty: 1_000,
    masrafKimOder: null,
    apartmentFeatures: [],
    company: { name: "F", address: null, contactPhones: [], contactEmails: [], bankAccounts: [
      { currency: "TRY", bankNameBranch: null, bankName: "B", branchName: null, accountName: null, bankAddress: null, iban: "TR1", swift: null },
    ] },
    project: { name: "P", province: null, district: null, neighborhood: null, ada: null, parsel: null, address: null, plannedCompletionDate: null, siteFeatures: [], storeFeatures: [] },
    apartment: { id: unitNo, unitNo, floor: 1, type: "2+1", orientation: null, areaM2: 100, planKey: null },
    contractId: `c-${unitNo}`,
    contract: { currency, customers: [] },
    agent: null,
    companyAuthority: null,
    installments: [{ installmentNo: 1, dueDate: new Date(2026, 9, 1), amount: 40_000 }],
    expenseItems: [{ expenseItem: "Tapu", payer: "ALICI", amount: 2_500 }],
  };
}

test("Word: EUR/eski sözleşmede '€ …' aynı; USD'de tüm para etiketleri USD + {para_birimi}", () => {
  const legacy = buildContractTemplateData(contractSale(undefined, 250_000));
  assert.equal(legacy.satis_fiyati, "€ 250.000");
  assert.equal(legacy.gecikme_ceza_tutari, "€ 1.000");
  assert.equal(legacy.para_birimi, "EUR");
  const usd = buildContractTemplateData(contractSale("USD", 120_000));
  assert.equal(usd.satis_fiyati, "120.000 USD");
  assert.equal(usd.gecikme_ceza_tutari, "1.000 USD");
  assert.equal(usd.para_birimi, "USD");
  assert.deepEqual(usd.taksitler, [{ taksit_tarihi: "01.10.2026", taksit_tutari: "40.000 USD" }]);
  assert.equal((usd.masraflar as { masraf_tutari: string }[])[0].masraf_tutari, "2.500 USD");
  // Banka döngüsündeki para_birimi hesabın kendi birimi (değişmedi).
  assert.equal((usd.firma_banka_hesaplari as { para_birimi: string }[])[0].para_birimi, "TRY");
});

test("Word: _ru ve _en etiketleri dilden bağımsız birlikte dolar; çevirisi yoksa boş", () => {
  const sale = {
    ...contractSale("EUR", 250_000),
    masrafKimOder: "ALICI" as const,
    apartmentFeatures: ["Buzdolabı", "Fırın"],
    project: { ...contractSale("EUR", 1).project, siteFeatures: ["Sauna"], storeFeatures: ["Duşakabin"] },
  };
  const d = buildContractTemplateData(sale, {
    featureNameRu: { "Buzdolabı": "Холодильник" },
    featureNameEn: { "Buzdolabı": "Refrigerator", "Fırın": "Oven" },
    siteFeatureNameRu: { Sauna: "Сауна" },
    siteFeatureNameEn: { Sauna: "Sauna" },
    storeFeatureNameRu: { "Duşakabin": "Душевая кабина" },
    storeFeatureNameEn: { "Duşakabin": "Shower cabin" },
  });
  assert.equal(d.masraf_kim_oder, "Alıcı");
  assert.equal(d.masraf_kim_oder_ru, "Покупатель");
  assert.equal(d.masraf_kim_oder_en, "Buyer");
  assert.deepEqual(d.esyalar, [
    { esya_adi: "Buzdolabı", esya_adi_ru: "Холодильник", esya_adi_en: "Refrigerator" },
    { esya_adi: "Fırın", esya_adi_ru: "", esya_adi_en: "Oven" },
  ]);
  assert.deepEqual(d.site_ozellikleri, [{ ozellik_adi: "Sauna", ozellik_adi_ru: "Сауна", ozellik_adi_en: "Sauna" }]);
  assert.deepEqual(d.dukkan_ozellikleri, [
    { ozellik_adi: "Duşakabin", ozellik_adi_ru: "Душевая кабина", ozellik_adi_en: "Shower cabin" },
  ]);
  const row = (d.masraflar as Record<string, string>[])[0];
  assert.equal(row.masraf_kim_oder_ru, "Покупатель");
  assert.equal(row.masraf_kim_oder_en, "Buyer");
  // Harita verilmezse tüm çeviri etiketleri boş (bozulmaz).
  const bare = buildContractTemplateData(sale);
  assert.deepEqual((bare.esyalar as Record<string, string>[])[0], { esya_adi: "Buzdolabı", esya_adi_ru: "", esya_adi_en: "" });
});

test("Word toplu: tek birimde toplam; farklı birimler toplanmaz", () => {
  const buyer = { name: "C", nationality: null, passportNo: null, motherName: null, fatherName: null, address: null, phone: null, email: null };
  const eur = buildBundledContractTemplateData(buyer, [contractSale("EUR", 250_000, "A1"), contractSale("EUR", 185_000, "A2")]);
  assert.equal(eur.toplam_satis_fiyati, "€ 435.000");
  assert.equal(eur.para_birimi, "EUR");
  const mixed = buildBundledContractTemplateData(buyer, [contractSale("EUR", 250_000, "A1"), contractSale("USD", 120_000, "A2")]);
  assert.equal(mixed.toplam_satis_fiyati, "€ 250.000 + 120.000 USD");
  assert.equal(mixed.para_birimi, "EUR, USD");
  assert.deepEqual(
    (mixed.daire_fiyatlari as { fiyat: string }[]).map((d) => d.fiyat),
    ["€ 250.000", "120.000 USD"]
  );
});

test("Audit: para birimi değişikliği — EUR'a dönüşte kur '—', silinen kayıt özeti etiketli", () => {
  const ch = computeAuditChanges(
    { currency: "USD", eurRate: 0.8790436005625879 },
    { currency: "EUR", eurRate: 1 }
  );
  assert.deepEqual(
    ch.map((c) => [c.label, c.oldValue, c.newValue]),
    [
      ["Para Birimi", "USD", "EUR"],
      ["Sözleşme Kuru", "1 EUR = 1,1376 USD", "—"],
    ]
  );
  const meta = computeAuditChanges(null, { deletedCollections: "1 kayıt · 5.000,00 USD (€ 4.395,13)" });
  assert.equal(meta[0].label, "Silinen Tahsilatlar");
});

console.log("ödeme kur notu (paymentRateNote):");

test("Manuel karşılık: örtük kur tutarlardan, 54,9999 değil 55", () => {
  const base = { originalAmount: 55_000, originalCurrency: "TRY", contractAmount: 1000, exchangeRateType: "MANUEL" };
  assert.equal(paymentRateNote({ ...base, exchangeRate: 1000 / 55_000 }, "EUR"), "Manuel karşılık (≈ 1 EUR = 55 TRY)");
  // saklanan kur ne olursa olsun not iki tutardan hesaplanır
  assert.equal(paymentRateNote({ ...base, exchangeRate: 0.0181818181 }, "EUR"), "Manuel karşılık (≈ 1 EUR = 55 TRY)");
  assert.equal(
    paymentRateNote({ originalAmount: 30_000, originalCurrency: "TRY", contractAmount: 620, exchangeRate: null, exchangeRateType: "MANUEL" }, "USD"),
    "Manuel karşılık (≈ 1 USD = 48,3871 TRY)"
  );
  assert.equal(
    paymentRateNote({ originalAmount: 1000, originalCurrency: "EUR", contractAmount: 1150, exchangeRate: 1, exchangeRateType: "MANUEL" }, "USD"),
    "Manuel karşılık (≈ 1 EUR = 1,15 USD)"
  );
});

test("Merkez Bankası: kullanılan kur; EUR ödeme → not yok", () => {
  assert.equal(
    paymentRateNote({ originalAmount: 55_000, originalCurrency: "TRY", contractAmount: 998.5, exchangeRate: 0.0181546, exchangeRateType: "MERKEZ_BANKASI" }, "EUR"),
    "Kur: 1 EUR = 55,0825 TRY"
  );
  assert.equal(
    paymentRateNote({ originalAmount: 1000, originalCurrency: "EUR", contractAmount: 1000, exchangeRate: 1, exchangeRateType: "MERKEZ_BANKASI" }, "EUR"),
    null
  );
});

console.log(`\n${passed} test geçti.`);
