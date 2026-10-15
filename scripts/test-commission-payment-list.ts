// Standalone unit tests for the Komisyon Ödemeleri filter/note helpers
// (src/lib/commission-payment-list.ts) shared by the Acente Kartı table and the
// Acente Fişi PDF. Run with `npm run test:commission-payments` (tsx).
import assert from "node:assert/strict";
import {
  commissionPaymentFiltersToQuery,
  describeCommissionPaymentFilters,
  filterCommissionPayments,
  parseCommissionPaymentFilters,
  type CommissionPaymentListRow,
} from "../src/lib/commission-payment-list";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// Turkish local midnight instants (as the DatePicker stores them).
const day = (key: string) => new Date(`${key}T00:00:00+03:00`);

function row(p: Partial<CommissionPaymentListRow> & { id: string }): CommissionPaymentListRow {
  return {
    saleId: "s1", contractId: "c1", contractNumber: "2026-0001", paymentDate: day("2026-09-15"),
    projectId: "p1", projectName: "Deniz Konutları", apartmentId: "a1", unitNo: "A-1",
    customerName: "Ayşe Yılmaz", originalAmount: 100, originalCurrency: "EUR", amountEur: 100,
    contractAmount: 100, contractCurrency: "EUR", exchangeRateType: "MERKEZ_BANKASI", exchangeRate: 1,
    paymentMethod: "BANKA", notes: null, cancelled: false, ...p,
  };
}

const rows = [
  row({ id: "1" }),
  row({ id: "2", paymentDate: day("2026-09-30"), apartmentId: "a2", unitNo: "A-2", customerName: "İsmail Işık" }),
  row({ id: "3", paymentDate: day("2026-10-01"), projectId: "p2", projectName: "Orman Evleri", apartmentId: "b1", unitNo: "B-1", cancelled: true }),
];
const ids = (r: CommissionPaymentListRow[]) => r.map((x) => x.id).join(",");

console.log("filtre:");
test("filtre yok → tüm satırlar (iptal dahil)", () => {
  assert.equal(ids(filterCommissionPayments(rows, {})), "1,2,3");
});
test("tarih aralığı İstanbul günüyle, iki uç dahil", () => {
  assert.equal(ids(filterCommissionPayments(rows, { from: "2026-09-30", to: "2026-09-30" })), "2");
  assert.equal(ids(filterCommissionPayments(rows, { from: "2026-09-16" })), "2,3");
  assert.equal(ids(filterCommissionPayments(rows, { to: "2026-09-15" })), "1");
});
test("proje + daire", () => {
  assert.equal(ids(filterCommissionPayments(rows, { projectId: "p1" })), "1,2");
  assert.equal(ids(filterCommissionPayments(rows, { projectId: "p1", apartmentId: "a2" })), "2");
});
test("müşteri araması Türkçe büyük/küçük harf duyarsız", () => {
  assert.equal(ids(filterCommissionPayments(rows, { customer: "ışık" })), "2");
  assert.equal(ids(filterCommissionPayments(rows, { customer: "İSMAİL" })), "2");
  assert.equal(ids(filterCommissionPayments(rows, { customer: "AYŞE" })), "1,3");
});

console.log("not / sorgu:");
test("filtre yoksa not yok", () => {
  assert.equal(describeCommissionPaymentFilters({}, rows), null);
});
test("not seçili filtreleri adlarıyla yazar", () => {
  assert.equal(
    describeCommissionPaymentFilters({ from: "2026-09-01", projectId: "p1", apartmentId: "a2", customer: "ayşe" }, rows),
    'Filtre — Tarih: 01.09.2026 – … · Proje: Deniz Konutları · Daire: A-2 · Müşteri: "ayşe"',
  );
});
test("sorgu metni ↔ ayrıştırma (geçersiz tarih atılır)", () => {
  assert.equal(commissionPaymentFiltersToQuery({}), "");
  const q = commissionPaymentFiltersToQuery({ from: "2026-09-01", projectId: "p1" });
  const sp = new URLSearchParams(q.slice(1));
  assert.deepEqual(parseCommissionPaymentFilters((k) => sp.get(k)), {
    from: "2026-09-01", to: undefined, projectId: "p1", apartmentId: undefined, customer: undefined,
  });
  const bad = new URLSearchParams("from=2026-9-1&to=abc");
  assert.equal(parseCommissionPaymentFilters((k) => bad.get(k)).from, undefined);
  assert.equal(parseCommissionPaymentFilters((k) => bad.get(k)).to, undefined);
});

console.log(`\n${passed} test geçti.`);
