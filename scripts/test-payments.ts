// Standalone unit tests for the payment write resolver (src/lib/payments.ts
// resolvePaymentForWrite) with INJECTED daily rates — no network, no DB.
// Run with `npm run test:payments`. Expected values computed by hand.
import assert from "node:assert/strict";
import { resolvePaymentForWrite, paymentDbFields, type DailyRates } from "../src/lib/payments";
import { computeInstallmentAllocations } from "../src/lib/installment-status";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const D = new Date("2026-09-25T00:00:00+03:00");
const RATE_DATE = new Date("2026-09-25T00:00:00.000Z");
// 25.09.2026 bülteni: EURTRY 55,5878; USDTRY 48,79 (USD→EUR = 48,79/55,5878)
const TRY_EUR = 1 / 55.5878;
const USD_EUR = 48.79 / 55.5878;
const ok = (original: number | null, contract: number | null): DailyRates => ({
  original, contract, rateDate: RATE_DATE, tcmbStatus: "ok",
});
const down: DailyRates = { original: null, contract: null, rateDate: null, tcmbStatus: "unavailable" };
const eurOnly: DailyRates = { original: 1, contract: 1, rateDate: null, tcmbStatus: "not-needed" };

async function main() {
  console.log("EUR sözleşme (bugünkü tüm veri):");

  await test("EUR ödeme → tutar aynen; kur 1; bülten yok (eski davranış)", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "EUR", originalAmount: 250_000, exchangeRateType: "MERKEZ_BANKASI" },
      "EUR", eurOnly);
    assert.deepEqual(paymentDbFields(r), {
      amountEur: 250_000, contractAmount: 250_000, originalAmount: 250_000, originalCurrency: "EUR",
      exchangeRateType: "MERKEZ_BANKASI", exchangeRate: 1, contractRate: 1, rateDate: null,
    });
  });

  await test("TRY ödeme, TCMB: 100.000 TRY → 1.798,96 € (eski formülden fark < yarım kuruş)", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 100_000, exchangeRateType: "MERKEZ_BANKASI" },
      "EUR", ok(TRY_EUR, 1));
    // 100.000 / 55,5878 = 1.798,9558… → 1.798,96
    assert.equal(r.amountEur, 1798.96);
    assert.equal(r.contractAmount, 1798.96); // EUR sözleşmede borçtan düşen = EUR
    assert.equal(r.exchangeRate, TRY_EUR);
    assert.equal(r.exchangeRateType, "MERKEZ_BANKASI");
    assert.equal(r.rateDate, RATE_DATE);
    const oldFormula = 100_000 * TRY_EUR; // eski: yuvarlanmamış
    assert.ok(Math.abs(r.amountEur - oldFormula) <= 0.005, `fark ${r.amountEur - oldFormula}`);
  });

  await test("TRY ödeme, Manuel Karşılık 1.800 €: borçtan 1.800 €, EUR değeri de 1.800 (TCMB kullanılmaz, kur farkı 0)", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 100_000, exchangeRateType: "MANUEL", manualContractAmount: 1800 },
      "EUR", ok(TRY_EUR, 1));
    assert.equal(r.contractAmount, 1800);
    assert.equal(r.amountEur, 1800);
    assert.equal(r.exchangeRate, 1800 / 100_000);
    assert.equal(r.exchangeRateType, "MANUEL");
    assert.equal(r.eurFromContractRate, false);
  });

  await test("Merkez Bankası modu değişmedi: aynı ödeme TCMB'den 1.798,96 €", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 100_000, exchangeRateType: "MERKEZ_BANKASI", manualContractAmount: 1800 },
      "EUR", ok(TRY_EUR, 1));
    assert.equal(r.contractAmount, 1798.96);
    assert.equal(r.amountEur, 1798.96);
    assert.equal(r.exchangeRateType, "MERKEZ_BANKASI");
  });

  await test("TCMB yok, TRY ödeme: tek elle giriş (EUR) iki alanı da doldurur, MANUEL, bülten yok", async () => {
    await assert.rejects(
      resolvePaymentForWrite(
        { date: D, originalCurrency: "TRY", originalAmount: 100_000, exchangeRateType: "MERKEZ_BANKASI" },
        "EUR", down),
      /EUR karşılığını elle girin/
    );
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 100_000, exchangeRateType: "MERKEZ_BANKASI", manualAmountEur: 1790 },
      "EUR", down);
    assert.equal(r.amountEur, 1790);
    assert.equal(r.contractAmount, 1790);
    assert.equal(r.exchangeRateType, "MANUEL");
    assert.equal(r.rateDate, null);
  });

  console.log("EUR dışı sözleşme (commit 10 sonrası):");

  await test("TRY ödeme, USD sözleşme, TCMB: 48.790 TRY → 1.000 USD, 877,71 €", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 48_790, exchangeRateType: "MERKEZ_BANKASI" },
      "USD", ok(TRY_EUR, USD_EUR));
    // 48.790 / 48,79 = 1.000 USD; 48.790 / 55,5878 = 877,7106 → 877,71
    assert.equal(r.contractAmount, 1000);
    assert.equal(r.amountEur, 877.71);
  });

  await test("EUR ödeme, USD sözleşme: EUR tam; USD karşılığı çapraz kurdan", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "EUR", originalAmount: 1000, exchangeRateType: "MERKEZ_BANKASI" },
      "USD", ok(1, USD_EUR));
    // 1.000 × 55,5878 / 48,79 = 1.139,3277… → 1.139,33
    assert.equal(r.amountEur, 1000);
    assert.equal(r.contractAmount, 1139.33);
  });

  await test("Manuel Karşılık, USD sözleşme: 620 USD borçtan; EUR (raporlar) = 620 × günün USD kuru", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 30_000, exchangeRateType: "MANUEL", manualContractAmount: 620 },
      "USD", ok(TRY_EUR, USD_EUR));
    // 620 × 48,79 / 55,5878 = 30.249,8 / 55,5878 = 544,1813… → 544,18
    assert.equal(r.contractAmount, 620);
    assert.equal(r.amountEur, 544.18);
    assert.equal(r.eurFromContractRate, false);
  });

  await test("Manuel Karşılık, USD sözleşme, TCMB yok: EUR sözleşmenin kilitli kuruyla (uyarı bayrağı)", async () => {
    const r = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 30_000, exchangeRateType: "MANUEL", manualContractAmount: 620 },
      "USD", down, 0.9);
    assert.equal(r.contractAmount, 620); // borç DEĞİŞMEZ
    assert.equal(r.amountEur, 558);
    assert.equal(r.eurFromContractRate, true);
  });

  await test("TCMB yok, EUR ödeme, TRY sözleşme: sözleşme karşılığı istenir (EUR tam)", async () => {
    await assert.rejects(
      resolvePaymentForWrite(
        { date: D, originalCurrency: "EUR", originalAmount: 1000, exchangeRateType: "MERKEZ_BANKASI" },
        "TRY", down),
      /TRY/
    );
  });

  console.log("Borç hesabı sözleşme para biriminde (commit 6):");

  await test("USD sözleşme, TRY ödemeler: kalan ve taksit durumu USD'de tam (kur kayması yok)", async () => {
    // Taksitler: 1.000 USD (vadesi geçmiş) + 1.000 USD (gelecek). Ödemeler TRY.
    const installments = [
      { id: "t1", dueDate: new Date("2026-01-01"), amountEur: 1000 },
      { id: "t2", dueDate: new Date("2099-01-01"), amountEur: 1000 },
    ];
    // 1) 48.790 TRY, TCMB → tam 1.000 USD (48.790 / 48,79)
    const p1 = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 48_790, exchangeRateType: "MERKEZ_BANKASI" },
      "USD", ok(TRY_EUR, USD_EUR));
    // 2) 30.000 TRY, MANUEL pazarlık: 620 USD
    const p2 = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 30_000, exchangeRateType: "MANUEL", manualContractAmount: 620 },
      "USD", ok(TRY_EUR, USD_EUR));
    const collected = p1.contractAmount + p2.contractAmount; // 1.620 USD — borçtan düşen
    const alloc = computeInstallmentAllocations(installments, collected);
    assert.equal(alloc.byId.t1.status, "ODENDI");
    assert.equal(alloc.byId.t1.remaining, 0);
    assert.equal(alloc.byId.t2.status, "KISMI_ODENDI");
    assert.equal(alloc.byId.t2.remaining, 380); // 2.000 − 1.620
    assert.equal(alloc.totalOverpayment, 0);
    // Gerçek EUR ayrı ve daha küçük (farklı kurlar) — borcu etkilemez.
    assert.notEqual(p1.amountEur + p2.amountEur, collected);
  });

  await test("fazla ödeme de sözleşme biriminde: 1.020 USD manuel ödeme, 1.000 USD taksit → 20 USD", async () => {
    const p = await resolvePaymentForWrite(
      { date: D, originalCurrency: "TRY", originalAmount: 50_000, exchangeRateType: "MANUEL", manualContractAmount: 1020 },
      "USD", ok(TRY_EUR, USD_EUR));
    const alloc = computeInstallmentAllocations(
      [{ id: "t", dueDate: new Date("2026-01-01"), amountEur: 1000 }],
      p.contractAmount
    );
    assert.equal(alloc.totalOverpayment, 20);
  });

  console.log(`\n${passed} test geçti.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
