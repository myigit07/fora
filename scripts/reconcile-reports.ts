// Mutabakat (YALNIZ OKUMA) — çoklu para birimi rapor toplamları.
//   npx tsx --env-file=.env scripts/reconcile-reports.ts [companyId]
// Üç bağımsız hesabı kuruş düzeyinde karşılaştırır:
//   A) Bağımsız: ham SQL + bu dosyadaki ayrı kur/pay hesabı (uygulama kodu KULLANILMAZ).
//   B) Genel Bakış: loadSalesForReports → computeDashboardTotals.
//   C) Rapor satırları: computePerProjectReceivables satırlarının toplamı.
// Ayrıca her satışta: salePriceEur = collectedEur − fxDiffEur + remainingEur.
// Tolerans: EUR dışı sözleşmelerde satış başına en fazla 1 kuruş (pay/kur yuvarlaması);
// EUR sözleşmelerde 0. Hiçbir şey yazılmaz (oturum READ ONLY).
import { Client } from "pg";
import { loadSalesForReports } from "../src/lib/reports/sales-for-reports";
import {
  computeDashboardTotals,
  computePerProjectReceivables,
} from "../src/app/(app)/raporlar/aggregations";
import { prisma } from "../src/lib/prisma";

const cents = (x: number) => Math.round(x * 100);

/** Bağımsız largest-remainder (uygulamanınkinden ayrı yazıldı). */
function shares(prices: number[], totalCents: number): number[] {
  const w = prices.map((p) => Math.max(0, Math.round(p * 100)));
  const W = w.reduce((a, b) => a + b, 0) || 1;
  const ideal = w.map((x) => (totalCents * x) / W);
  const base = ideal.map(Math.floor);
  let left = totalCents - base.reduce((a, b) => a + b, 0);
  const order = ideal.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) base[order[k % order.length].i] += 1;
  return base;
}

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
  const companyId =
    process.argv[2] ??
    (await db.query(`SELECT company_id FROM sales GROUP BY company_id ORDER BY count(*) DESC LIMIT 1`)).rows[0].company_id;

  // ── A) Bağımsız hesap ──────────────────────────────────────────────────────
  const { rows: contracts } = await db.query(
    `SELECT id, contract_number, currency, eur_rate::float AS rate, payment_entry_mode AS mode
     FROM contracts WHERE company_id=$1`, [companyId]);
  const { rows: sales } = await db.query(
    `SELECT id, contract_id, status, sale_price::float AS price FROM sales WHERE company_id=$1`, [companyId]);
  const { rows: cols } = await db.query(
    `SELECT col.sale_id, col.contract_id, col.amount_eur::float AS eur, col.contract_amount::float AS ca
     FROM collections col
     LEFT JOIN sales s ON s.id = col.sale_id
     LEFT JOIN contracts c ON c.id = col.contract_id
     WHERE s.company_id=$1 OR c.company_id=$1`, [companyId]);

  let aRevenue = 0, aCollectedEur = 0, aAtRate = 0, maxTolerance = 0;
  const perContract: Record<string, { revenue: number; collected: number; fx: number; remaining: number }> = {};
  for (const ct of contracts) {
    const all = sales.filter((s) => s.contract_id === ct.id);
    const active = all.filter((s) => s.status === "AKTIF");
    if (active.length === 0) continue;
    const totalCents = Math.round(all.reduce((a, s) => a + s.price, 0) * ct.rate * 100);
    const sh = shares(all.map((s) => s.price), totalCents);
    const revenue = all.reduce((a, s, i) => a + (s.status === "AKTIF" ? sh[i] : 0), 0);
    const saleIds = new Set(active.map((s) => s.id));
    const mine = cols.filter((c) => saleIds.has(c.sale_id) || c.contract_id === ct.id);
    const collected = mine.reduce((a, c) => a + cents(c.eur), 0);
    const atRate = Math.round(mine.reduce((a, c) => a + c.ca, 0) * ct.rate * 100);
    aRevenue += revenue; aCollectedEur += collected; aAtRate += atRate;
    if (ct.currency !== "EUR") maxTolerance += active.length;
    perContract[ct.contract_number] = {
      revenue, collected, fx: collected - atRate, remaining: revenue - atRate,
    };
  }
  const A = { revenue: aRevenue, collected: aCollectedEur, fx: aCollectedEur - aAtRate, remaining: aRevenue - aAtRate };

  // ── B) Genel Bakış (uygulama yükleyicisi + agregasyon) ────────────────────
  const loaded = await loadSalesForReports(companyId);
  const t = computeDashboardTotals(loaded);
  const B = {
    revenue: cents(t.totalRevenueEur), collected: cents(t.totalCollectedEur),
    fx: cents(t.totalFxDiffEur), remaining: cents(t.totalRemainingEur),
  };

  // ── C) Rapor satırlarının toplamı (Tahsilat & Alacak, proje bazlı) ────────
  const rows = computePerProjectReceivables(loaded);
  const C = {
    revenue: rows.reduce((a, r) => a + cents(r.totalReceivable), 0),
    collected: rows.reduce((a, r) => a + cents(r.collected), 0),
    fx: rows.reduce((a, r) => a + cents(r.fxDiff), 0),
    remaining: rows.reduce((a, r) => a + cents(r.remaining), 0),
  };

  // ── Satış başına eşitlik ──────────────────────────────────────────────────
  const broken = loaded.filter(
    (s) => cents(s.salePriceEur) !== cents(s.collectedEur) - cents(s.fxDiffEur) + cents(s.remainingEur)
  );

  const fmt = (o: Record<string, number>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (v / 100).toFixed(2)]));
  console.log("Sözleşme bazlı (bağımsız):");
  console.table(Object.fromEntries(Object.entries(perContract).map(([k, v]) => [k, fmt(v)])));
  console.table({ "A bağımsız": fmt(A), "B Genel Bakış": fmt(B), "C rapor satırları": fmt(C) });

  let ok = true;
  for (const k of ["revenue", "collected", "fx", "remaining"] as const) {
    const dAB = Math.abs(A[k] - B[k]);
    const dBC = Math.abs(B[k] - C[k]);
    const pass = dAB <= maxTolerance && dBC === 0;
    if (!pass) ok = false;
    console.log(`${pass ? "OK " : "HATA"} ${k}: A−B ${dAB} kuruş (tolerans ${maxTolerance}), B−C ${dBC} kuruş`);
  }
  const eq = cents(t.totalRevenueEur) === cents(t.totalCollectedEur) - cents(t.totalFxDiffEur) + cents(t.totalRemainingEur);
  console.log(`${eq ? "OK " : "HATA"} Genel Bakış: Satış = Tahsil − Kur Farkı + Kalan`);
  console.log(`${broken.length === 0 ? "OK " : "HATA"} satış başına eşitlik (${loaded.length} satış, bozuk ${broken.length})`);
  if (!eq || broken.length) ok = false;

  await db.end();
  await prisma.$disconnect();
  console.log(ok ? "\nMUTABAKAT: TÜMÜ TUTUYOR" : "\nMUTABAKAT: FARK VAR");
  process.exit(ok ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(2);
});
