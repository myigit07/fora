// Standalone unit tests for the pure Sözleşme (Contract) helpers.
// No jest/vitest in this repo — run with `npm run test:contract` (tsx). Any
// failing assertion throws and the process exits non-zero.
import assert from "node:assert/strict";
import {
  distributeByPriceRatio,
  type DistributableSale,
} from "../src/lib/contract/distribute";
import { formatContractNumber } from "../src/lib/contract/contract-number";
import { distributeOrtakContract, ortakShares } from "../src/lib/contract/ortak-report-distribution";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** Assert the shares sum EXACTLY to the total (in cents) — the core invariant. */
function assertSumsToTotal(
  shares: { amountEur: number }[],
  totalEur: number,
): void {
  const sumCents = shares.reduce((s, x) => s + Math.round(x.amountEur * 100), 0);
  assert.equal(sumCents, Math.round(totalEur * 100));
}

console.log("distributeByPriceRatio:");

test("even division splits equally", () => {
  const sales: DistributableSale[] = [
    { id: "a", priceEur: 100 },
    { id: "b", priceEur: 100 },
  ];
  const out = distributeByPriceRatio(1000, sales);
  assert.deepEqual(out, [
    { id: "a", amountEur: 500 },
    { id: "b", amountEur: 500 },
  ]);
  assertSumsToTotal(out, 1000);
});

test("uneven division assigns the remainder deterministically (no lost cent)", () => {
  // 100 / 3 → 33.33 each leaves 0.01; largest-remainder gives it to index 0.
  const sales: DistributableSale[] = [
    { id: "a", priceEur: 1 },
    { id: "b", priceEur: 1 },
    { id: "c", priceEur: 1 },
  ];
  const out = distributeByPriceRatio(100, sales);
  assert.deepEqual(out, [
    { id: "a", amountEur: 33.34 },
    { id: "b", amountEur: 33.33 },
    { id: "c", amountEur: 33.33 },
  ]);
  assertSumsToTotal(out, 100);
});

test("price-weighted split is proportional and exact", () => {
  // Weights 300k / 100k = 3:1 of 10.000 → 7.500 / 2.500.
  const sales: DistributableSale[] = [
    { id: "big", priceEur: 300000 },
    { id: "small", priceEur: 100000 },
  ];
  const out = distributeByPriceRatio(10000, sales);
  assert.deepEqual(out, [
    { id: "big", amountEur: 7500 },
    { id: "small", amountEur: 2500 },
  ]);
  assertSumsToTotal(out, 10000);
});

test("very different magnitudes stay exact to the cent", () => {
  const sales: DistributableSale[] = [
    { id: "a", priceEur: 999999 },
    { id: "b", priceEur: 1 },
    { id: "c", priceEur: 12345.67 },
  ];
  const out = distributeByPriceRatio(87654.32, sales);
  assertSumsToTotal(out, 87654.32);
  // Dominant Sale takes the lion's share; tiny Sale rounds to ~0.
  assert.ok(out[0].amountEur > 86000);
  assert.ok(out[1].amountEur >= 0 && out[1].amountEur < 1);
});

test("single Sale receives the entire total", () => {
  const out = distributeByPriceRatio(4321.99, [{ id: "solo", priceEur: 250000 }]);
  assert.deepEqual(out, [{ id: "solo", amountEur: 4321.99 }]);
});

test("empty Sale list returns empty", () => {
  assert.deepEqual(distributeByPriceRatio(1000, []), []);
});

test("all-zero prices fall back to an even split", () => {
  const sales: DistributableSale[] = [
    { id: "a", priceEur: 0 },
    { id: "b", priceEur: 0 },
    { id: "c", priceEur: 0 },
  ];
  const out = distributeByPriceRatio(10, sales);
  assert.deepEqual(out, [
    { id: "a", amountEur: 3.34 },
    { id: "b", amountEur: 3.33 },
    { id: "c", amountEur: 3.33 },
  ]);
  assertSumsToTotal(out, 10);
});

test("a hostile ratio still never loses or invents a cent", () => {
  const sales: DistributableSale[] = [
    { id: "a", priceEur: 33.33 },
    { id: "b", priceEur: 33.33 },
    { id: "c", priceEur: 33.34 },
  ];
  const out = distributeByPriceRatio(0.01, sales);
  assertSumsToTotal(out, 0.01);
});

console.log("ORTAK dağıtımı (çoklu para birimi):");

test("ortakShares: sözleşme tahsilatı TÜM dairelere fiyat oranında, kuruşu kuruşuna", () => {
  // 300.000 + 100.000 → %75 / %25; 100.000,01 → 75.000,01 + 25.000,00 (kalan kuruş büyük kalıntıya)
  const shares = ortakShares(
    [
      { id: "a", price: 300_000 },
      { id: "b", price: 100_000 },
    ],
    100_000.01
  );
  assert.equal(shares.get("a"), 75_000.01);
  assert.equal(shares.get("b"), 25_000);
});

test("ortakShares: tek daire gösterilse bile payı TÜM dairelere göre (filtreden bağımsız)", () => {
  // Liste yalnız "b"yi gösterse de ağırlık a+b'dir → b'nin payı 25.000, 100.000 değil.
  const shares = ortakShares(
    [
      { id: "a", price: 300_000 },
      { id: "b", price: 100_000 },
    ],
    100_000
  );
  assert.equal(shares.get("b"), 25_000);
});

test("distributeOrtakContract: tahsil edilen = contractAmount; olay listesi gerçek EUR", () => {
  // Manuel TRY tahsilat: borçtan 1.800 düşer, gerçek EUR 1.797,57.
  const ledgers = distributeOrtakContract(
    [
      { id: "a", salePriceEur: 60_000, unitNo: "A1" },
      { id: "b", salePriceEur: 40_000, unitNo: "B1" },
    ],
    [],
    [{ id: "c1", date: new Date("2026-09-28"), amountEur: 1797.57, contractAmount: 1800, paymentMethod: "BANKA" }],
    "2026-0001"
  );
  // 1.800 → 1.080 / 720 (%60 / %40)
  assert.equal(ledgers.get("a")!.totalCollected, 1080);
  assert.equal(ledgers.get("b")!.totalCollected, 720);
  // Ham kayıt temsilci daireye (en küçük daire no: A1) BÜTÜN ve gerçek EUR ile.
  assert.equal(ledgers.get("a")!.collections[0].amountEur, 1797.57);
  assert.equal(ledgers.get("b")!.collections.length, 0);
});

console.log("formatContractNumber:");

test("pads the sequence to 4 digits", () => {
  assert.equal(formatContractNumber(2026, 1), "2026-0001");
  assert.equal(formatContractNumber(2026, 42), "2026-0042");
});

test("does not truncate sequences beyond 9999", () => {
  assert.equal(formatContractNumber(2026, 12345), "2026-12345");
});

console.log(`\nAll ${passed} contract-helper tests passed.`);
