// Standalone unit tests for the buyer ownership-share helpers
// (src/lib/contract/ownership-split.ts). Run with `npm run test:ownership` (tsx).
// Expected values are written BY HAND.
import assert from "node:assert/strict";
import {
  equalOwnershipSplit,
  isEqualSplitOrEmpty,
  ownershipSharesError,
  ownershipSharesForWrite,
  redistributeOwnership,
} from "../src/lib/contract/ownership-split";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const hundredthsSum = (xs: number[]) => xs.reduce((s, x) => s + Math.round(x * 100), 0);

console.log("eşit bölüşüm (kalan son alıcıya):");
test("1 alıcı → 100", () => assert.deepEqual(equalOwnershipSplit(1), [100]));
test("2 alıcı → 50 / 50", () => assert.deepEqual(equalOwnershipSplit(2), [50, 50]));
test("3 alıcı → 33,33 / 33,33 / 33,34", () => assert.deepEqual(equalOwnershipSplit(3), [33.33, 33.33, 33.34]));
test("4 alıcı → 25 × 4", () => assert.deepEqual(equalOwnershipSplit(4), [25, 25, 25, 25]));
test("7 alıcı → 14,28 × 6 + 14,32", () =>
  assert.deepEqual(equalOwnershipSplit(7), [14.28, 14.28, 14.28, 14.28, 14.28, 14.28, 14.32]));
test("her bölüşümün toplamı tam 100 (yüzdebirlik)", () => {
  for (let n = 1; n <= 12; n++) assert.equal(hundredthsSum(equalOwnershipSplit(n)), 10000, `n=${n}`);
});

console.log("toplam kontrolü:");
test("tek alıcı her zaman geçerli", () => assert.equal(ownershipSharesError([undefined]), null));
test("doğru paylar geçer (float hatası yok)", () => {
  assert.equal(ownershipSharesError([33.33, 33.33, 33.34]), null);
  assert.equal(ownershipSharesError([0.1, 0.2, 99.7]), null);
  assert.equal(ownershipSharesError([60, 40]), null);
});
test("toplam 100 değilse hata (şu anki toplam yazılır)", () => {
  assert.match(ownershipSharesError([50, 40]) ?? "", /toplamı %100 olmalıdır \(şu an %90\)/);
  assert.match(ownershipSharesError([33.33, 33.33, 33.33]) ?? "", /şu an %99,99/);
});
test("boş pay hata", () => assert.match(ownershipSharesError([50, undefined]) ?? "", /girilmelidir/));
test("0 ya da negatif pay hata", () => {
  assert.match(ownershipSharesError([0, 100]) ?? "", /büyük/);
  assert.match(ownershipSharesError([-10, 110]) ?? "", /büyük/);
});
test("100'den büyük pay hata", () => assert.match(ownershipSharesError([100.01, 0.01]) ?? "", /en fazla %100/));
test("ikiden fazla ondalık hata", () => assert.match(ownershipSharesError([33.333, 66.667]) ?? "", /iki ondalık/));
test("NaN (boşaltılmış kutu) hata", () => assert.match(ownershipSharesError([Number.NaN, 100]) ?? "", /girilmelidir/));

console.log("yeniden dağıtım (ekle/çıkar):");
test("otomatik paylar yeni sayıya göre yeniden eşit bölünür", () => {
  // 2 alıcı (50/50) + 1 yeni → 33,33 / 33,33 / 33,34
  assert.deepEqual(redistributeOwnership([50, 50], [0, 1, -1]), [33.33, 33.33, 33.34]);
  // 3 alıcı eşit → biri çıkınca 50/50
  assert.deepEqual(redistributeOwnership([33.33, 33.33, 33.34], [0, 2]), [50, 50]);
  // hepsi boş (eski kayıt) → eşit
  assert.deepEqual(redistributeOwnership([undefined, undefined], [0, 1, -1]), [33.33, 33.33, 33.34]);
});
test("elle değiştirilmiş paylar korunur, yeni alıcı boş başlar", () => {
  assert.deepEqual(redistributeOwnership([60, 40], [0, 1, -1]), [60, 40, undefined]);
  assert.deepEqual(redistributeOwnership([60, 30, 10], [0, 2]), [60, 10]);
});
test("tek alıcı kalınca 100", () => assert.deepEqual(redistributeOwnership([60, 40], [1]), [100]));
test("isEqualSplitOrEmpty", () => {
  assert.equal(isEqualSplitOrEmpty([50, 50]), true);
  assert.equal(isEqualSplitOrEmpty([60, 40]), false);
  assert.equal(isEqualSplitOrEmpty([null, null]), true);
});

console.log("kayıt:");
test("tek alıcı → 100 yazılır; 2+ alıcı yüzdebirliğe yuvarlanmış değerler", () => {
  assert.deepEqual(ownershipSharesForWrite([undefined]), [100]);
  assert.deepEqual(ownershipSharesForWrite([33.33, 33.33, 33.34]), [33.33, 33.33, 33.34]);
});

console.log(`\n${passed} test geçti.`);
