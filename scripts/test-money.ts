// Standalone unit tests for the multi-currency money module (src/lib/money).
// No jest/vitest in this repo — run with `npm run test:money` (tsx). Any failing
// assertion throws and the process exits non-zero.
//
// Every expected value below was computed BY HAND (shown in the comments), not
// by re-running the formula under test.
import assert from "node:assert/strict";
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

test("TRY ödeme, USD sözleşme, MANUEL: sözleşme karşılığı elle 1.260 USD, EUR yine TCMB'den 1.125", () => {
  const r = resolvePaymentAmounts({
    originalAmount: 45_000,
    originalCurrency: "TRY",
    contractCurrency: "USD",
    mode: "MANUEL",
    dailyEurRates: { original: 0.025, contract: 0.9 },
    manualContractAmount: 1260,
  });
  assert.equal(r.contractAmount, 1260);
  assert.equal(r.amountEur, 1125);
  assert.equal(r.contractRate, 1260 / 45_000);
  assert.equal(r.exchangeRateType, "MANUEL");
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

console.log(`\n${passed} test geçti.`);
