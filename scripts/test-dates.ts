// Standalone unit tests for the Turkish-calendar date rules (src/lib/date-range.ts)
// and the filters that use them (audit-log-filters). Pure — no DB, no network.
// Must pass under ANY process TZ: run `npm run test:dates` with TZ=UTC and
// TZ=Europe/Istanbul (and anything else).
import assert from "node:assert/strict";
import {
  istanbulDateKey,
  istanbulDayStart,
  istanbulDayEnd,
  parseRangeStart,
  parseRangeEnd,
} from "../src/lib/date-range";
import { buildAuditLogWhere } from "../src/lib/audit-log-filters";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const tr = (s: string) => new Date(`${s}+03:00`); // Türkiye yerel saati → an
const iso = (d: Date) => d.toISOString();

console.log(`süreç TZ: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
console.log("istanbulDayStart / istanbulDayEnd:");

test("28.09.2026 = 27.09 21:00Z .. 28.09 20:59:59.999Z", () => {
  assert.equal(iso(istanbulDayStart("2026-09-28")), "2026-09-27T21:00:00.000Z");
  assert.equal(iso(istanbulDayEnd("2026-09-28")), "2026-09-28T20:59:59.999Z");
});

test("ay sonu: 30.09 bitişi 01.10 başlangıcından 1 ms önce", () => {
  assert.equal(istanbulDayEnd("2026-09-30").getTime() + 1, istanbulDayStart("2026-10-01").getTime());
  assert.equal(iso(istanbulDayStart("2026-10-01")), "2026-09-30T21:00:00.000Z");
});

test("yıl sonu: 31.12.2025 → 01.01.2026 sınırı", () => {
  assert.equal(iso(istanbulDayEnd("2025-12-31")), "2025-12-31T20:59:59.999Z");
  assert.equal(iso(istanbulDayStart("2026-01-01")), "2025-12-31T21:00:00.000Z");
});

test("şubat sonu (artık olmayan yıl) ve artık yıl", () => {
  assert.equal(iso(istanbulDayEnd("2026-02-28")), "2026-02-28T20:59:59.999Z");
  assert.equal(iso(istanbulDayStart("2028-02-29")), "2028-02-28T21:00:00.000Z");
});

test("yaz saati dönemi (2015, UTC+3 yaz / UTC+2 kış) — sabit +3 varsayılmaz", () => {
  // 2015 Temmuz: EEST (UTC+3); 2015 Ocak: EET (UTC+2).
  assert.equal(iso(istanbulDayStart("2015-07-15")), "2015-07-14T21:00:00.000Z");
  assert.equal(iso(istanbulDayStart("2015-01-15")), "2015-01-14T22:00:00.000Z");
});

console.log("istanbulDateKey (gece yarısı sınırı):");

test("TR 00:00 ve 23:59:59.999 aynı güne; 1 ms sonrası ertesi güne", () => {
  assert.equal(istanbulDateKey(tr("2026-09-28T00:00:00")), "2026-09-28");
  assert.equal(istanbulDateKey(tr("2026-09-28T23:59:59.999")), "2026-09-28");
  assert.equal(istanbulDateKey(new Date(tr("2026-09-28T23:59:59.999").getTime() + 1)), "2026-09-29");
});

test("TR 01.01.2026 00:30 → 2026 (UTC'de hâlâ 2025)", () => {
  const d = tr("2026-01-01T00:30:00");
  assert.equal(d.getUTCFullYear(), 2025);
  assert.equal(istanbulDateKey(d), "2026-01-01");
});

console.log("parseRangeStart / parseRangeEnd:");

test("çıplak tarih = Türkiye günü; DatePicker değeri (TR gece yarısı) aralıkta", () => {
  const from = parseRangeStart("2026-09-28");
  const to = parseRangeEnd("2026-09-28");
  const picked = tr("2026-09-28T00:00:00"); // DB'de 2026-09-27 21:00Z
  assert.ok(picked >= from && picked <= to);
  // Komşu günlerin gece yarısı DAHİL DEĞİL.
  assert.ok(!(tr("2026-09-27T00:00:00") >= from));
  assert.ok(!(tr("2026-09-29T00:00:00") <= to));
});

test("tam ISO an aynen kullanılır (Satış Sözleşmeleri filtresi yolu)", () => {
  assert.equal(iso(parseRangeStart("2026-09-27T21:00:00.000Z")), "2026-09-27T21:00:00.000Z");
  assert.equal(iso(parseRangeEnd("2026-09-28T20:59:59.999Z")), "2026-09-28T20:59:59.999Z");
});

test("ay sonu aralığı 01.09–30.09: 30.09 23:30 dahil, 01.10 00:30 hariç", () => {
  const from = parseRangeStart("2026-09-01");
  const to = parseRangeEnd("2026-09-30");
  assert.ok(tr("2026-09-01T00:00:00") >= from);
  assert.ok(tr("2026-09-30T23:30:00") <= to);
  assert.ok(!(tr("2026-10-01T00:30:00") <= to));
  assert.ok(!(tr("2026-08-31T23:30:00") >= from));
});

console.log("buildAuditLogWhere (asimetri kalktı):");

test("başlangıç ve bitiş aynı kurala göre: TR 00:30 ve 23:30 dahil, ertesi gün 00:30 hariç", () => {
  const w = buildAuditLogWhere({ dateFrom: "2026-09-28", dateTo: "2026-09-28" }).createdAt as { gte: Date; lte: Date };
  assert.equal(iso(w.gte), "2026-09-27T21:00:00.000Z");
  assert.equal(iso(w.lte), "2026-09-28T20:59:59.999Z");
  const inRange = (d: Date) => d >= w.gte && d <= w.lte;
  assert.ok(inRange(tr("2026-09-28T00:30:00")));
  assert.ok(inRange(tr("2026-09-28T23:30:00")));
  assert.ok(!inRange(tr("2026-09-29T00:30:00")));
  assert.ok(!inRange(tr("2026-09-27T23:30:00")));
});

console.log(`\n${passed} test geçti.`);
