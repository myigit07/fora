// Standalone unit tests for the pure Satış fiyat/indirim/komisyon helpers
// (src/lib/contract/pricing.ts) and the contract planner that consumes them.
// No jest/vitest in this repo — run with `npm run test:pricing` (tsx). Any
// failing assertion throws and the process exits non-zero.
//
// Every expected value below was computed BY HAND (shown in the comments), not
// by re-running the formula under test.
import assert from "node:assert/strict";
import {
  LISTE_NET_ORANI,
  roundEur,
  calcListPriceNet,
  resolveListPriceNet,
  calcBasePrice,
  calcGrossDiscount,
  calcNetDiscount,
  calcCommissionRate,
  derivePricing,
  aggregatePricing,
  nextListPrices,
  toPricingSource,
} from "../src/lib/contract/pricing";
import { planContract, type PlanDaireInput } from "../src/lib/contract/plan";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** Ratios are not money — compare them with a tolerance, not exact cents. */
function assertRatio(actual: number, expected: number): void {
  assert.ok(
    Math.abs(actual - expected) < 1e-12,
    `oran ${actual} beklenen ${expected}`,
  );
}

console.log("roundEur:");

test("rounds half away from zero to whole cents", () => {
  assert.equal(roundEur(1.005), 1.01); // 100.4999… float → still 1.01
  assert.equal(roundEur(-1.005), -1.01);
  assert.equal(roundEur(0.1 + 0.2), 0.3);
  assert.equal(roundEur(2.344), 2.34);
});

test("never returns negative zero", () => {
  assert.ok(Object.is(roundEur(-0.001), 0));
});

console.log("calcListPriceNet / resolveListPriceNet:");

test("net = brüt × 0,85 (LISTE_NET_ORANI is independent of commission)", () => {
  assert.equal(LISTE_NET_ORANI, 0.85);
  // 200.000 × 0,85 = 170.000
  assert.equal(calcListPriceNet(200_000), 170_000);
  // 123.456,78 × 0,85 = 104.938,263 → 104.938,26
  assert.equal(calcListPriceNet(123_456.78), 104_938.26);
});

test("auto mode ignores the submitted net and recomputes from brüt", () => {
  assert.equal(resolveListPriceNet(200_000, 1, false), 170_000);
});

test("manual mode keeps the user's net (rounded to cents) regardless of brüt", () => {
  assert.equal(resolveListPriceNet(200_000, 150_000.004, true), 150_000);
});

test("form: gross change re-derives net only while net is not manual", () => {
  // Daire Kartı 200.000 → otomatik: Net 170.000
  assert.deepEqual(nextListPrices(200_000, false, false), {
    listPriceGrossEur: 200_000,
    listPriceGrossManual: false,
    listPriceNetEur: 170_000,
  });
  // Kullanıcı Brüt yazdı, Net manuel → Net'e dokunulmaz (anahtar hiç yok)
  assert.deepEqual(nextListPrices(210_000, true, true), {
    listPriceGrossEur: 210_000,
    listPriceGrossManual: true,
  });
});

console.log("türetilen alanlar — normal indirim:");

// Liste Brüt 200.000 → Liste Net 170.000 (otomatik)
// Satış 180.000, Komisyon 27.000
// Baz        = 180.000 − 27.000   = 153.000
// Brüt İnd.  = 200.000 − 180.000  =  20.000 → 20.000 / 200.000 = %10
// Net İnd.   = 170.000 − 153.000  =  17.000 → 17.000 / 170.000 = %10
// Kom. oranı = 27.000 / 180.000   = %15
test("base price, gross/net discount and commission rate", () => {
  assert.equal(calcBasePrice(180_000, 27_000), 153_000);
  const gross = calcGrossDiscount(200_000, 180_000);
  assert.equal(gross.tutar, 20_000);
  assertRatio(gross.oran, 0.1);
  const net = calcNetDiscount(153_000, 170_000);
  assert.equal(net.tutar, 17_000);
  assertRatio(net.oran, 0.1);
  assertRatio(calcCommissionRate(27_000, 180_000), 0.15);
});

test("derivePricing bundles the same figures", () => {
  const d = derivePricing({
    listPriceGrossEur: 200_000,
    listPriceNetEur: 170_000,
    salePriceEur: 180_000,
    commissionAmountEur: 27_000,
  });
  assert.equal(d.basePriceEur, 153_000);
  assert.equal(d.grossDiscount.tutar, 20_000);
  assert.equal(d.netDiscount.tutar, 17_000);
  assertRatio(d.commissionRate, 0.15);
});

// Kullanıcının bildirdiği senaryo (2026-09-26): Baz, Net listenin ÜSTÜNDE →
// indirim yok, fazla → Net İndirim NEGATİF olmalı (Brüt İndirim ile aynı yön:
// liste − gerçekleşen).
// Brüt 300.000, Net 255.000, Satış 280.000, Komisyon 20.000
//   Baz = 260.000; Brüt İnd. = 20.000 (%6,67); Net İnd. = 255.000 − 260.000 = −5.000 (−%1,96)
test("user scenario: base above net list → negative net discount", () => {
  const d = derivePricing({
    listPriceGrossEur: 300_000,
    listPriceNetEur: 255_000,
    salePriceEur: 280_000,
    commissionAmountEur: 20_000,
  });
  assert.equal(d.basePriceEur, 260_000);
  assert.equal(d.grossDiscount.tutar, 20_000);
  assert.equal(d.netDiscount.tutar, -5_000);
  assertRatio(d.netDiscount.oran, -5_000 / 255_000);
});

console.log("negatif indirim (satış liste fiyatının üstünde):");

// Brüt 100.000, Net 85.000, Satış 110.000, Komisyon 5.000
// Baz       = 110.000 − 5.000   = 105.000
// Brüt İnd. = 100.000 − 110.000 = −10.000 → −%10  (kırpılmaz)
// Net İnd.  = 85.000 − 105.000  = −20.000 → −20.000 / 85.000 = −%23,529…
test("negative gross discount is kept as-is (no clamping)", () => {
  const d = derivePricing({
    listPriceGrossEur: 100_000,
    listPriceNetEur: 85_000,
    salePriceEur: 110_000,
    commissionAmountEur: 5_000,
  });
  assert.equal(d.basePriceEur, 105_000);
  assert.equal(d.grossDiscount.tutar, -10_000);
  assertRatio(d.grossDiscount.oran, -0.1);
  assert.equal(d.netDiscount.tutar, -20_000);
  assertRatio(d.netDiscount.oran, -20_000 / 85_000);
});

console.log("komisyonsuz doğrudan satış:");

// Brüt 150.000, Net 127.500, Satış 140.000, Komisyon 0
// Baz = 140.000; Brüt İnd. = 10.000 (%6,67); Net İnd. = 127.500 − 140.000 = −12.500 (−%9,80…)
test("direct sale: base = sale price, commission rate 0", () => {
  const d = derivePricing({
    listPriceGrossEur: 150_000,
    listPriceNetEur: 127_500,
    salePriceEur: 140_000,
    commissionAmountEur: 0,
  });
  assert.equal(d.basePriceEur, 140_000);
  assert.equal(d.grossDiscount.tutar, 10_000);
  assert.equal(d.netDiscount.tutar, -12_500);
  assertRatio(d.netDiscount.oran, -12_500 / 127_500);
  assert.equal(d.commissionRate, 0);
});

test("zero denominators yield ratio 0, never NaN/Infinity", () => {
  assert.equal(calcGrossDiscount(0, 10).oran, 0);
  assert.equal(calcNetDiscount(10, 0).oran, 0);
  assert.equal(calcCommissionRate(10, 0), 0);
});

test("toPricingSource counts commission only for ACENTE_ILE (same gate as visibility)", () => {
  const row = { listPriceGrossEur: 100_000, listPriceNetEur: 85_000, salePriceEur: 90_000, commissionAmountEur: 9_000 };
  assert.equal(toPricingSource({ ...row, salesChannel: "ACENTE_ILE" }).commissionAmountEur, 9_000);
  // Kanalı boş (eski içe aktarım) satır: gizli komisyon Baz'a sızmaz → Baz = Satış
  const legacy = derivePricing(toPricingSource({ ...row, salesChannel: null }));
  assert.equal(legacy.basePriceEur, 90_000);
});

console.log("aggregatePricing (çok satış — ağırlıklı oran):");

// A: Brüt 100.000 / Net 85.000 / Satış 90.000 / Kom 10.000 → Baz 80.000
//    Brüt İnd. 10.000 (%10), Net İnd. 85.000 − 80.000 = 5.000
// B: Brüt 300.000 / Net 255.000 / Satış 300.000 / Kom 0 → Baz 300.000
//    Brüt İnd. 0 (%0), Net İnd. 255.000 − 300.000 = −45.000
// Toplam: Brüt 400.000, Net 340.000, Satış 390.000, Kom 10.000, Baz 380.000
//   Brüt İnd. 10.000 → 10.000 / 400.000 = %2,5
//   (satış başına oran ortalaması (%10 + %0)/2 = %5 OLURDU — yasak)
//   Net İnd. 340.000 − 380.000 = −40.000 → −40.000 / 340.000 = −%11,764…
test("ratios come from totals, never from averaging per-sale ratios", () => {
  const agg = aggregatePricing([
    { listPriceGrossEur: 100_000, listPriceNetEur: 85_000, salePriceEur: 90_000, commissionAmountEur: 10_000 },
    { listPriceGrossEur: 300_000, listPriceNetEur: 255_000, salePriceEur: 300_000, commissionAmountEur: 0 },
  ]);
  assert.equal(agg.listPriceGrossEur, 400_000);
  assert.equal(agg.listPriceNetEur, 340_000);
  assert.equal(agg.salePriceEur, 390_000);
  assert.equal(agg.commissionAmountEur, 10_000);
  assert.equal(agg.basePriceEur, 380_000);
  assert.equal(agg.grossDiscount.tutar, 10_000);
  assertRatio(agg.grossDiscount.oran, 0.025);
  assert.notEqual(agg.grossDiscount.oran, 0.05);
  assert.equal(agg.netDiscount.tutar, -40_000);
  assertRatio(agg.netDiscount.oran, -40_000 / 340_000);
  assertRatio(agg.commissionRate, 10_000 / 390_000);
});

test("empty set aggregates to zeros", () => {
  const agg = aggregatePricing([]);
  assert.equal(agg.salePriceEur, 0);
  assert.equal(agg.grossDiscount.oran, 0);
});

console.log("planContract:");

function daire(p: Partial<PlanDaireInput> & { key: string }): PlanDaireInput {
  return {
    listPriceGrossEur: 100_000,
    listPriceNetEur: 0,
    listPriceNetManual: false,
    salePriceEur: 90_000,
    commissionAmountEur: 0,
    installments: [],
    ...p,
  };
}

test("agent channel keeps the MANUAL commission and resolves auto net", () => {
  const plan = planContract({
    salesChannel: "ACENTE_ILE",
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: null,
    daires: [daire({ key: "0", commissionAmountEur: 12_345.678 })],
  });
  const d = plan.daires[0];
  assert.equal(d.salePriceEur, 90_000);
  assert.equal(d.commissionAmountEur, 12_345.68);
  assert.equal(d.listPriceNetEur, 85_000); // 100.000 × 0,85
  assert.equal(d.commissionSource, "MANUAL");
});

test("direct channel forces commission to 0 even if one was submitted", () => {
  const plan = planContract({
    salesChannel: "FIRMA_DIREKT",
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: 5_000,
    daires: [daire({ key: "0", commissionAmountEur: 9_999 }), daire({ key: "1" })],
  });
  assert.deepEqual(
    plan.daires.map((d) => [d.commissionAmountEur, d.commissionSource]),
    [
      [0, "MANUAL"],
      [0, "MANUAL"],
    ],
  );
});

test("manual net survives in the plan", () => {
  const plan = planContract({
    salesChannel: "FIRMA_DIREKT",
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: null,
    daires: [daire({ key: "0", listPriceNetEur: 80_000, listPriceNetManual: true })],
  });
  assert.equal(plan.daires[0].listPriceNetEur, 80_000);
});

// Müzakere edilen toplam 15.000, satış fiyatları 300.000 / 100.000 (3:1)
//   → 11.250 / 3.750; girilen per-daire komisyon yok sayılır.
test("CONTRACT_DISTRIBUTED splits the negotiated total by manual sale price", () => {
  const plan = planContract({
    salesChannel: "ACENTE_ILE",
    paymentEntryMode: "ORTAK",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: 15_000,
    daires: [
      daire({ key: "0", listPriceGrossEur: 320_000, salePriceEur: 300_000, commissionAmountEur: 1 }),
      daire({ key: "1", listPriceGrossEur: 110_000, salePriceEur: 100_000, commissionAmountEur: 1 }),
    ],
  });
  assert.deepEqual(
    plan.daires.map((d) => [d.commissionAmountEur, d.commissionSource]),
    [
      [11_250, "CONTRACT_DISTRIBUTED"],
      [3_750, "CONTRACT_DISTRIBUTED"],
    ],
  );
  const cents = plan.daires.reduce((s, d) => s + Math.round(d.commissionAmountEur * 100), 0);
  assert.equal(cents, 1_500_000);
  // Baz = 300.000 − 11.250 = 288.750; Net liste = 320.000 × 0,85 = 272.000
  // Net İnd. = 272.000 − 288.750 = −16.750
  const first = plan.daires[0];
  const d = derivePricing({
    listPriceGrossEur: 320_000,
    listPriceNetEur: first.listPriceNetEur,
    salePriceEur: first.salePriceEur,
    commissionAmountEur: first.commissionAmountEur,
  });
  assert.equal(d.basePriceEur, 288_750);
  assert.equal(d.netDiscount.tutar, -16_750);
});

test("CONTRACT_DISTRIBUTED with an uneven split is still cent-exact", () => {
  // 10.000 / 3 eşit satış → 3.333,34 + 3.333,33 + 3.333,33
  const plan = planContract({
    salesChannel: "ACENTE_ILE",
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: 10_000,
    daires: [daire({ key: "0" }), daire({ key: "1" }), daire({ key: "2" })],
  });
  assert.deepEqual(
    plan.daires.map((d) => d.commissionAmountEur),
    [3_333.34, 3_333.33, 3_333.33],
  );
});

console.log(`\n${passed} test geçti.`);
