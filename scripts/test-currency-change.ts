// Standalone tests for the contract currency-change helpers
// (src/lib/contract/currency-change.ts): proportional installment preview and
// the shared client/server validation. Run with `npm run test:currency-change` (tsx).
import assert from "node:assert/strict";
import {
  scaleInstallments,
  sumMoney,
  validateCurrencyChange,
  type CurrencyChangeInput,
  type CurrencyChangeShape,
} from "../src/lib/contract/currency-change";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

test("2026-0004 planı (76.500 EUR) → 4.250.000 TL: oranlı, toplam tam", () => {
  const out = scaleInstallments([20000, 10000, 10000, 20000, 16500], 4250000);
  assert.deepEqual(out.slice(0, 4), [1111111.11, 555555.56, 555555.56, 1111111.11]);
  assert.equal(sumMoney(out), 4250000);
});

test("yuvarlama farkı SON taksitte", () => {
  const out = scaleInstallments([1, 1, 1], 100);
  assert.deepEqual(out, [33.33, 33.33, 33.34]);
});

test("eski toplam 0 → eşit bölünür, toplam tam", () => {
  const out = scaleInstallments([0, 0, 0], 10);
  assert.equal(sumMoney(out), 10);
});

test("boş plan → boş", () => {
  assert.deepEqual(scaleInstallments([], 500), []);
});

test("kuruş toplamı float tozu bırakmaz", () => {
  assert.equal(sumMoney([0.1, 0.2]), 0.3);
});

const daireShape: CurrencyChangeShape = {
  paymentEntryMode: "DAIRE_BAZLI",
  negotiated: false,
  sales: [
    { saleId: "s1", label: "A-1", isAgentChannel: true, listPriceNetManual: false, extraWorksAmount: 0, deliveryDelayPenalty: 100, installmentIds: ["i1", "i2"] },
  ],
  sharedInstallmentIds: [],
  expenseItemIds: [],
};
const okInput = (): CurrencyChangeInput => ({
  sales: [
    { saleId: "s1", salePrice: 1000, listPriceGross: 1200, commissionAmount: 100, deliveryDelayPenalty: 5000,
      installments: [{ id: "i1", amount: 400 }, { id: "i2", amount: 600 }] },
  ],
  sharedInstallments: [],
  expenseItems: [],
});

test("geçerli Daire Bazlı giriş → null", () => {
  assert.equal(validateCurrencyChange(daireShape, okInput()), null);
});

test("taksit toplamı ≠ Satış Fiyatı → hata", () => {
  const i = okInput();
  i.sales[0].installments[1].amount = 599.99;
  assert.match(validateCurrencyChange(daireShape, i) ?? "", /taksit toplamı/);
});

test("Satış Fiyatı / Liste Fiyatı (Brüt) zorunlu", () => {
  const a = okInput();
  a.sales[0].salePrice = 0;
  assert.match(validateCurrencyChange(daireShape, a) ?? "", /Satış Fiyatı/);
  const b = okInput();
  b.sales[0].listPriceGross = 0;
  assert.match(validateCurrencyChange(daireShape, b) ?? "", /Liste Fiyatı \(Brüt\)/);
});

test("Acente İle: Komisyon zorunlu (0 kabul)", () => {
  const a = okInput();
  a.sales[0].commissionAmount = null;
  assert.match(validateCurrencyChange(daireShape, a) ?? "", /Komisyon/);
  const b = okInput();
  b.sales[0].commissionAmount = 0;
  assert.equal(validateCurrencyChange(daireShape, b), null);
});

test("eskisi ≠ 0 olan ceza yeniden girilmeli", () => {
  const a = okInput();
  a.sales[0].deliveryDelayPenalty = null;
  assert.match(validateCurrencyChange(daireShape, a) ?? "", /ceza/);
});

test("manuel Liste Fiyatı (Net) yeniden girilmeli", () => {
  const shape = { ...daireShape, sales: [{ ...daireShape.sales[0], listPriceNetManual: true }] };
  assert.match(validateCurrencyChange(shape, okInput()) ?? "", /Liste Fiyatı \(Net\)/);
});

test("taksit kümesi değişmiş / daire eksik → yeniden aç uyarısı", () => {
  const a = okInput();
  a.sales[0].installments = [{ id: "i1", amount: 1000 }];
  assert.match(validateCurrencyChange(daireShape, a) ?? "", /yeniden açın/);
  assert.match(validateCurrencyChange(daireShape, { ...okInput(), sales: [] }) ?? "", /yeniden açın/);
});

test("ORTAK: ortak plan toplamı = Σ Satış Fiyatı; pazarlıklı toplam zorunlu", () => {
  const shape: CurrencyChangeShape = {
    paymentEntryMode: "ORTAK",
    negotiated: true,
    sales: ["a", "b"].map((id) => ({ saleId: id, label: id, isAgentChannel: true, listPriceNetManual: false, extraWorksAmount: 0, deliveryDelayPenalty: 0, installmentIds: [] })),
    sharedInstallmentIds: ["x"],
    expenseItemIds: ["e1"],
  };
  const input: CurrencyChangeInput = {
    sales: [
      { saleId: "a", salePrice: 300, listPriceGross: 350, installments: [] },
      { saleId: "b", salePrice: 700, listPriceGross: 800, installments: [] },
    ],
    sharedInstallments: [{ id: "x", amount: 1000 }],
    negotiatedCommissionTotal: 50,
    expenseItems: [{ id: "e1", amount: 20 }],
  };
  assert.equal(validateCurrencyChange(shape, input), null);
  assert.match(validateCurrencyChange(shape, { ...input, sharedInstallments: [{ id: "x", amount: 999 }] }) ?? "", /Ortak taksit/);
  assert.match(validateCurrencyChange(shape, { ...input, negotiatedCommissionTotal: null }) ?? "", /pazarlıklı/);
  assert.match(validateCurrencyChange(shape, { ...input, expenseItems: [{ id: "e1", amount: 0 }] }) ?? "", /masraf/);
});

console.log(`\n${passed} test geçti.`);
