// Standalone tests for the shared apartment display-status helper
// (src/lib/apartment-status.ts) used by the Daireler list / filter / Excel,
// Daire Kartı and the Daireler PDF. Run with `npm run test:apartment-status` (tsx).
import assert from "node:assert/strict";
import { deriveDisplayStatus, type ApartmentStatus } from "../src/lib/apartment-status";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const ALL: ApartmentStatus[] = ["MUSAIT", "SATILDI", "REZERVE"];

test("aktif satış → Satıldı (saklanan durum ne olursa olsun)", () => {
  for (const status of ALL) assert.equal(deriveDisplayStatus({ status, hasActiveSale: true }), "SATILDI");
});

test("aktif satış yok + saklanan Rezerve → Rezerve", () => {
  assert.equal(deriveDisplayStatus({ status: "REZERVE", hasActiveSale: false }), "REZERVE");
});

test("aktif satış yok + saklanan Müsait → Müsait", () => {
  assert.equal(deriveDisplayStatus({ status: "MUSAIT", hasActiveSale: false }), "MUSAIT");
});

test("stale: saklanan SATILDI ama aktif satış yok → Müsait", () => {
  assert.equal(deriveDisplayStatus({ status: "SATILDI", hasActiveSale: false }), "MUSAIT");
});

console.log(`\n${passed} test geçti.`);
