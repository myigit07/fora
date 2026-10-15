import {
  computeInstallmentAllocations,
  isOverdueStatus,
} from "@/lib/installment-status";
import { aggregatePricing, derivePricing, toPricingSource } from "@/lib/contract/pricing";
import { roundMoney, toEur } from "@/lib/money";
import type { SaleForReports } from "@/lib/reports/sales-for-reports";

export const MONTH_LABELS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
] as const;

// Tip + tek yükleyici: src/lib/reports/sales-for-reports.ts (EUR çevirisi orada).
// Buradaki fonksiyonlar YALNIZ EUR alanlarını toplar; sözleşme birimindeki ham
// tutarlar (collectedContract, installments[].amount) yalnız satış İÇİNDE FIFO için
// kullanılır ve sonuç satışın kuruyla EUR'ya çevrilir.
export type { SaleForReports } from "@/lib/reports/sales-for-reports";

export function computeMonthlySales(sales: SaleForReports[], year: number) {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    label: MONTH_LABELS[i],
    count: 0,
    totalEur: 0,
  }));

  for (const sale of sales) {
    if (sale.contractDate.getFullYear() !== year) continue;
    const m = sale.contractDate.getMonth();
    months[m].count += 1;
    months[m].totalEur += sale.salePriceEur;
  }

  return months;
}

export function computeYearlySalesTotals(sales: SaleForReports[]) {
  const byYear = new Map<number, { count: number; totalEur: number }>();
  for (const sale of sales) {
    const year = sale.contractDate.getFullYear();
    const existing = byYear.get(year) ?? { count: 0, totalEur: 0 };
    existing.count += 1;
    existing.totalEur += sale.salePriceEur;
    byYear.set(year, existing);
  }
  return Array.from(byYear.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, v]) => ({ label: String(year), ...v }));
}

export function getAvailableYears(sales: SaleForReports[]) {
  const years = new Set(sales.map((s) => s.contractDate.getFullYear()));
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export function computeApartmentTypeBreakdown(sales: SaleForReports[]) {
  const counts = new Map<string, number>();
  for (const sale of sales) {
    counts.set(sale.apartmentType, (counts.get(sale.apartmentType) ?? 0) + 1);
  }
  const total = sales.length;
  return Array.from(counts.entries())
    .map(([type, count]) => ({
      type,
      count,
      percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

export function computePerProjectSalesSummary(sales: SaleForReports[]) {
  const byProject = new Map<
    string,
    { projectName: string; salesCount: number; totalSalesEur: number }
  >();

  for (const sale of sales) {
    const existing = byProject.get(sale.projectId) ?? {
      projectName: sale.projectName,
      salesCount: 0,
      totalSalesEur: 0,
    };
    existing.salesCount += 1;
    existing.totalSalesEur += sale.salePriceEur;
    byProject.set(sale.projectId, existing);
  }

  return Array.from(byProject.values()).sort(
    (a, b) => b.totalSalesEur - a.totalSalesEur
  );
}

// FIFO, SÖZLEŞME para biriminde (taksit `amount` + collectedContract).
function saleAllocations(sale: SaleForReports) {
  return computeInstallmentAllocations(
    sale.installments.map((i) => ({ id: i.id, dueDate: i.dueDate, amountEur: i.amount })),
    sale.collectedContract
  );
}

/** Tahsilat yüzdesi — sözleşme para biriminde (kur farkından bağımsız). */
export function saleCollectedPercent(sale: SaleForReports): number {
  return sale.salePrice > 0 ? Math.round((sale.collectedContract / sale.salePrice) * 100) : 0;
}

/** Vadesi geçmiş tutar, SÖZLEŞME para biriminde (satır parantezleri için). */
export function saleOverdueContract(sale: SaleForReports) {
  // Overdue amount = the REMAINING balance of every past-due installment (FIFO
  // waterfall) — a partially-paid overdue installment counts only what it still
  // owes, not its full amount.
  const { byId } = saleAllocations(sale);
  return sale.installments.reduce((sum, i) => {
    const a = byId[i.id];
    return a && isOverdueStatus(a.status) ? sum + a.remaining : sum;
  }, 0);
}

/** Vadesi geçmiş tutar, EUR (sözleşme kuruyla). */
export function saleOverdueAmount(sale: SaleForReports) {
  return toEur(saleOverdueContract(sale), sale.eurRate);
}

export function computePerProjectReceivables(sales: SaleForReports[]) {
  const byProject = new Map<
    string,
    {
      projectName: string;
      totalReceivable: number;
      collected: number;
      fxDiff: number;
      remaining: number;
      overdue: number;
    }
  >();

  // totalReceivable = collected − fxDiff + remaining (her satırda kuruş düzeyinde).
  for (const sale of sales) {
    const existing = byProject.get(sale.projectId) ?? {
      projectName: sale.projectName,
      totalReceivable: 0,
      collected: 0,
      fxDiff: 0,
      remaining: 0,
      overdue: 0,
    };
    existing.totalReceivable += sale.salePriceEur;
    existing.collected += sale.collectedEur;
    existing.fxDiff += sale.fxDiffEur;
    existing.remaining += sale.remainingEur;
    existing.overdue += saleOverdueAmount(sale);
    byProject.set(sale.projectId, existing);
  }

  return Array.from(byProject.values()).sort((a, b) => b.totalReceivable - a.totalReceivable);
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}`;
}

// Generalizes the old fixed-12-month "upcoming collections" chart into an
// arbitrary [start, end] month range (or fully unbounded for "Tüm Zamanlar").
// When a range is given, every month in it is pre-seeded with 0 so gaps show
// as flat bars instead of disappearing from the x-axis.
export function computeExpectedCollectionsByRange(
  sales: SaleForReports[],
  start?: Date,
  end?: Date
) {
  const buckets = new Map<string, number>();
  const order: { key: string; label: string; sortKey: number }[] = [];

  function ensureBucket(d: Date) {
    const key = monthKey(d);
    if (!buckets.has(key)) {
      buckets.set(key, 0);
      order.push({
        key,
        label: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
        sortKey: d.getFullYear() * 12 + d.getMonth(),
      });
    }
  }

  if (start && end) {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(end.getFullYear(), end.getMonth(), 1);
    while (cursor <= last) {
      ensureBucket(cursor);
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  for (const sale of sales) {
    const { byId } = saleAllocations(sale);
    for (const inst of sale.installments) {
      // Expected future collection = the installment's REMAINING balance, so a
      // partially-paid installment contributes only what is still due. Sözleşme
      // biriminde kalan → sözleşme kuruyla EUR.
      const remaining = toEur(byId[inst.id]?.remaining ?? inst.amount, sale.eurRate);
      if (remaining <= 0) continue;
      if (start && inst.dueDate < start) continue;
      if (end && inst.dueDate > end) continue;
      ensureBucket(inst.dueDate);
      const key = monthKey(inst.dueDate);
      buckets.set(key, (buckets.get(key) ?? 0) + remaining);
    }
  }

  return order
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ key, label }) => ({ label, amount: buckets.get(key) ?? 0 }));
}

export type OverdueCustomerRow = {
  customerName: string;
  projectName: string;
  unitNo: string;
  overdueAmountEur: number;
  overdueCount: number;
  oldestOverdueDate: Date | null;
  salePriceEur: number;
  /** Kalan bakiye (EUR, sözleşme kuruyla). */
  remainingEur: number;
  /** Tahsilat yüzdesi (sözleşme para biriminde). */
  collectedPercent: number;
  /** Hiç tahsilat yok mu (yorum metni için). */
  hasCollections: boolean;
  /** Satır parantezleri: sözleşme para birimi + aynı tutarlar o birimde. */
  currency: string;
  overdueAmount: number;
  remaining: number;
};

export function computeOverdueCustomers(
  sales: SaleForReports[],
  sinceDate?: Date
): OverdueCustomerRow[] {
  const rows: OverdueCustomerRow[] = [];

  for (const sale of sales) {
    const { byId } = saleAllocations(sale);
    const overdue = sale.installments
      .filter((i) => isOverdueStatus(byId[i.id]?.status ?? "BEKLIYOR"))
      .filter((i) => !sinceDate || i.dueDate >= sinceDate);
    // Remaining balance of each overdue installment (not its full amount) —
    // sözleşme biriminde, sonra sözleşme kuruyla EUR.
    const overdueContract = overdue.reduce((sum, i) => sum + (byId[i.id]?.remaining ?? 0), 0);
    const amount = toEur(overdueContract, sale.eurRate);
    if (amount > 0) {
      const oldest = overdue.reduce<Date | null>(
        (min, i) => (min === null || i.dueDate < min ? i.dueDate : min),
        null
      );
      rows.push({
        customerName: sale.customerName,
        projectName: sale.projectName,
        unitNo: sale.unitNo,
        overdueAmountEur: amount,
        overdueCount: overdue.length,
        oldestOverdueDate: oldest,
        salePriceEur: sale.salePriceEur,
        remainingEur: sale.remainingEur,
        collectedPercent: saleCollectedPercent(sale),
        hasCollections: sale.collectedContract > 0,
        currency: sale.currency,
        overdueAmount: roundMoney(overdueContract),
        remaining: sale.remaining,
      });
    }
  }

  return rows.sort((a, b) => b.overdueAmountEur - a.overdueAmountEur);
}

// Consolidated overdue by SÖZLEŞME (contract): sums the overdue of every apartment
// under a contract into one row — the right granularity for a TEK_GIRIS contract
// whose shared plan was split across daireler. Only contracts with overdue > 0 are
// returned; salePrice/collected are summed across ALL the contract's (AKTIF) sales
// for context. A legacy null-contract sale becomes its own single-apartment row.
export type OverdueContractRow = {
  contractId: string | null;
  contractNumber: string; // "—" for a legacy null-contract sale
  customerNames: string;
  unitNos: string;
  daireCount: number;
  overdueAmountEur: number;
  overdueCount: number;
  oldestOverdueDate: Date | null;
  salePriceEur: number;
  /** Kalan bakiye (EUR, sözleşme kuruyla). */
  remainingEur: number;
  /** Satır parantezleri: sözleşme para birimi + aynı tutarlar o birimde. */
  currency: string;
  overdueAmount: number;
  remaining: number;
};

export function computeOverdueContracts(
  sales: SaleForReports[],
  sinceDate?: Date
): OverdueContractRow[] {
  const groups = new Map<
    string,
    {
      contractId: string | null;
      contractNumber: string;
      customers: Set<string>;
      units: Set<string>;
      daireCount: number;
      overdueAmountEur: number;
      overdueCount: number;
      oldestOverdueDate: Date | null;
      salePriceEur: number;
      remainingEur: number;
      currency: string;
      overdueAmount: number;
      remaining: number;
    }
  >();

  for (const sale of sales) {
    const key = sale.contractId ?? `s:${sale.id}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        contractId: sale.contractId ?? null,
        contractNumber: sale.contractNumber ?? "—",
        customers: new Set(),
        units: new Set(),
        daireCount: 0,
        overdueAmountEur: 0,
        overdueCount: 0,
        oldestOverdueDate: null,
        salePriceEur: 0,
        remainingEur: 0,
        currency: sale.currency,
        overdueAmount: 0,
        remaining: 0,
      };
      groups.set(key, g);
    }
    g.daireCount += 1;
    g.customers.add(sale.customerName);
    g.units.add(sale.unitNo);
    g.salePriceEur += sale.salePriceEur;
    g.remainingEur += sale.remainingEur;
    g.remaining += sale.remaining;

    const { byId } = saleAllocations(sale);
    const overdue = sale.installments
      .filter((i) => isOverdueStatus(byId[i.id]?.status ?? "BEKLIYOR"))
      .filter((i) => !sinceDate || i.dueDate >= sinceDate);
    const overdueContract = overdue.reduce((sum, i) => sum + (byId[i.id]?.remaining ?? 0), 0);
    g.overdueAmount += overdueContract;
    g.overdueAmountEur += toEur(overdueContract, sale.eurRate);
    g.overdueCount += overdue.length;
    for (const i of overdue) {
      if (g.oldestOverdueDate === null || i.dueDate < g.oldestOverdueDate) {
        g.oldestOverdueDate = i.dueDate;
      }
    }
  }

  return [...groups.values()]
    .filter((g) => g.overdueAmountEur > 0)
    .map((g) => ({
      contractId: g.contractId,
      contractNumber: g.contractNumber,
      customerNames: [...g.customers].join(", "),
      unitNos: [...g.units].join(", "),
      daireCount: g.daireCount,
      overdueAmountEur: g.overdueAmountEur,
      overdueCount: g.overdueCount,
      oldestOverdueDate: g.oldestOverdueDate,
      salePriceEur: g.salePriceEur,
      remainingEur: roundMoney(g.remainingEur),
      currency: g.currency,
      overdueAmount: roundMoney(g.overdueAmount),
      remaining: roundMoney(g.remaining),
    }))
    .sort((a, b) => b.overdueAmountEur - a.overdueAmountEur);
}

function wholeMonthsBetween(from: Date, to: Date): number {
  let months =
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) months -= 1; // not a full month yet
  return Math.max(0, months);
}

// Deterministic, rule-based Turkish commentary for an overdue-customer row —
// how long overdue, how many installments, oldest due date, and collection
// progress. No AI/LLM per row (must be fast + reliable for many rows).
export function buildOverdueCommentary(row: OverdueCustomerRow): string {
  const parts: string[] = [];

  if (row.oldestOverdueDate) {
    const months = wholeMonthsBetween(row.oldestOverdueDate, new Date());
    parts.push(months >= 1 ? `${months} ay gecikme` : "1 aydan az gecikme");
  }

  parts.push(`${row.overdueCount} taksit vadesi geçmiş`);

  if (row.oldestOverdueDate) {
    parts.push(`en eski vade ${row.oldestOverdueDate.toLocaleDateString("tr-TR")}`);
  }

  if (!row.hasCollections) {
    parts.push("hiç tahsilat yapılmamış");
  } else {
    parts.push(`%${Math.min(100, row.collectedPercent)} tahsil edildi`);
  }

  return parts.join(" · ");
}

export function computeYearlyExpectedCollections(sales: SaleForReports[]) {
  const buckets = new Map<number, number>();

  for (const sale of sales) {
    const { byId } = saleAllocations(sale);
    for (const inst of sale.installments) {
      const remaining = toEur(byId[inst.id]?.remaining ?? inst.amount, sale.eurRate);
      if (remaining <= 0) continue;
      const year = inst.dueDate.getFullYear();
      buckets.set(year, (buckets.get(year) ?? 0) + remaining);
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, amount]) => ({ year, amount }));
}

export type RealizedCollectionRow = {
  id: string;
  date: Date;
  amountEur: number;
  paymentMethod: "BANKA" | "NAKIT";
  projectName: string;
  unitNo: string;
  customerName: string;
  currentSalesRepNames: string | null;
  saleId: string;
  // Parent Sözleşme of this collection's sale → dashboard row links open the
  // Sözleşme Kartı. Null only for legacy null-contract sales (none post-reseed).
  contractId: string | null;
  // ORTAK contracts: contract number + whether this is the unified ORTAK row.
  // For an ORTAK row `unitNo` is the whole contract's apartment list ("D23, D38").
  contractNumber: string | null;
  isOrtak: boolean;
  overdueAmountEur: number;
  /** Satır parantezleri: sözleşme para birimi, borçtan düşen tutar, vadesi geçmiş (o birimde). */
  currency: string;
  contractAmount: number;
  overdueAmount: number;
};

export function computeRealizedCollections(
  sales: SaleForReports[],
  { projectId, start, end }: { projectId?: string; start?: Date; end?: Date } = {}
): RealizedCollectionRow[] {
  const rows: RealizedCollectionRow[] = [];

  // Pre-pass: contract-level overdue (sum of every apartment's distributed
  // overdue) so an ORTAK unified row shows the WHOLE contract's overdue, not just
  // the representative apartment's share. DAIRE_BAZLI rows keep their per-sale value.
  const contractOverdue = new Map<string, number>();
  const contractOverdueContract = new Map<string, number>();
  for (const sale of sales) {
    if (!sale.contractId) continue;
    contractOverdue.set(
      sale.contractId,
      (contractOverdue.get(sale.contractId) ?? 0) + saleOverdueAmount(sale)
    );
    contractOverdueContract.set(
      sale.contractId,
      (contractOverdueContract.get(sale.contractId) ?? 0) + saleOverdueContract(sale)
    );
  }

  for (const sale of sales) {
    if (projectId && sale.projectId !== projectId) continue;
    if (!sale.collections) continue;
    const overdueAmountEur = saleOverdueAmount(sale);
    const overdueContract = saleOverdueContract(sale);
    for (const c of sale.collections) {
      if (start && c.date < start) continue;
      if (end && c.date > end) continue;
      const isOrtak = !!c.ortak;
      rows.push({
        id: c.id,
        date: c.date,
        amountEur: c.amountEur,
        paymentMethod: c.paymentMethod,
        projectName: sale.projectName,
        // ORTAK: the whole contract's apartment list; else the single apartment.
        unitNo: c.ortak ? c.ortak.unitNosLabel : sale.unitNo,
        customerName: sale.customerName,
        currentSalesRepNames: sale.currentSalesRepNames ?? null,
        saleId: sale.id,
        contractId: sale.contractId ?? null,
        contractNumber: c.ortak ? c.ortak.contractNumber : sale.contractNumber ?? null,
        isOrtak,
        overdueAmountEur:
          isOrtak && sale.contractId
            ? contractOverdue.get(sale.contractId) ?? 0
            : overdueAmountEur,
        currency: sale.currency,
        contractAmount: c.contractAmount,
        overdueAmount: roundMoney(
          isOrtak && sale.contractId
            ? contractOverdueContract.get(sale.contractId) ?? 0
            : overdueContract
        ),
      });
    }
  }

  return rows.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function computeDashboardTotals(sales: SaleForReports[]) {
  const totalSalesCount = sales.length;
  const totalRevenueEur = sales.reduce((sum, s) => sum + s.salePriceEur, 0);
  // Tahsil Edilen = gerçek EUR (tahsilat günü kuru). Kalan = sözleşme kuruyla.
  // Eşitlik (kuruş düzeyinde): Satış = Tahsil Edilen − Kur Farkı + Kalan.
  const totalCollectedEur = sales.reduce((sum, s) => sum + s.collectedEur, 0);
  const totalFxDiffEur = sales.reduce((sum, s) => sum + s.fxDiffEur, 0);
  const totalRemainingEur = sales.reduce((sum, s) => sum + s.remainingEur, 0);
  const collectedAtContractRateEur = sales.reduce((sum, s) => sum + s.collectedAtContractRateEur, 0);
  const totalOverdueEur = sales.reduce((sum, s) => sum + saleOverdueAmount(s), 0);
  // Liste/Baz/İndirim toplamları TEK kaynaktan: oranlar toplam tutar / toplam
  // ilgili liste fiyatıdır (satış başına oran ortalaması DEĞİL).
  const pricing = aggregatePricing(sales.map(toPricingSource));
  // Same commission gate as computePerAgentSummary / getAgentSalesWithCommission:
  // only ACENTE_ILE sales carry real commission, so a stray-agentId direct/legacy
  // sale never inflates the "Toplam Komisyon" card.
  const totalCommissionEur = sales.reduce(
    (sum, s) => (s.salesChannel === "ACENTE_ILE" ? sum + s.commissionAmountEur : sum),
    0
  );
  // Tahsilat yüzdesi sözleşme para birimi mantığıyla (sözleşme kuruyla EUR'lar
  // üzerinden) — kur farkı yüzdeyi değiştirmez.
  const collectedPercent =
    totalRevenueEur > 0
      ? Math.min(100, Math.round((collectedAtContractRateEur / totalRevenueEur) * 100))
      : 0;

  return {
    totalSalesCount,
    totalRevenueEur,
    totalCollectedEur,
    totalFxDiffEur,
    totalRemainingEur,
    totalOverdueEur,
    totalListPriceGrossEur: pricing.listPriceGrossEur,
    totalListPriceNetEur: pricing.listPriceNetEur,
    totalGrossDiscountEur: pricing.grossDiscount.tutar,
    grossDiscountRate: pricing.grossDiscount.oran,
    totalNetDiscountEur: pricing.netDiscount.tutar,
    netDiscountRate: pricing.netDiscount.oran,
    totalCommissionEur,
    totalBasePriceEur: pricing.basePriceEur,
    collectedPercent,
  };
}

export function computePerProjectDashboardSummary(sales: SaleForReports[]) {
  const byProject = new Map<
    string,
    {
      projectName: string;
      salesCount: number;
      totalRevenueEur: number;
      collectedEur: number;
      collectedAtContractRateEur: number;
      remainingEur: number;
    }
  >();

  for (const sale of sales) {
    const existing = byProject.get(sale.projectId) ?? {
      projectName: sale.projectName,
      salesCount: 0,
      totalRevenueEur: 0,
      collectedEur: 0,
      collectedAtContractRateEur: 0,
      remainingEur: 0,
    };
    existing.salesCount += 1;
    existing.totalRevenueEur += sale.salePriceEur;
    existing.collectedEur += sale.collectedEur;
    existing.collectedAtContractRateEur += sale.collectedAtContractRateEur;
    existing.remainingEur += sale.remainingEur;
    byProject.set(sale.projectId, existing);
  }

  return Array.from(byProject.values())
    .map((p) => ({
      ...p,
      collectedPercent:
        p.totalRevenueEur > 0
          ? Math.round((p.collectedAtContractRateEur / p.totalRevenueEur) * 100)
          : 0,
    }))
    .sort((a, b) => b.totalRevenueEur - a.totalRevenueEur);
}

export function computePerAgentSummary(sales: SaleForReports[]) {
  const byAgent = new Map<
    string,
    {
      agentId: string;
      agentName: string;
      firmName: string | null;
      salesCount: number;
      totalSalesEur: number;
      totalCommission: number;
      paidCommission: number;
      remainingCommission: number;
      commissionFxDiff: number;
    }
  >();

  // totalCommission = paidCommission − commissionFxDiff + remainingCommission.
  for (const sale of sales) {
    if (!sale.agentId || !sale.agentName) continue;
    // Commission is only real for the ACENTE_ILE channel — mirror
    // getAgentSalesWithCommission exactly so the Acente & Komisyon report never
    // counts a stray-agentId direct/legacy sale that the Acente Kartı excludes.
    if (sale.salesChannel !== "ACENTE_ILE") continue;
    const existing = byAgent.get(sale.agentId) ?? {
      agentId: sale.agentId,
      agentName: sale.agentName,
      firmName: sale.agentFirmName,
      salesCount: 0,
      totalSalesEur: 0,
      totalCommission: 0,
      paidCommission: 0,
      remainingCommission: 0,
      commissionFxDiff: 0,
    };
    existing.salesCount += 1;
    existing.totalSalesEur += sale.salePriceEur;
    existing.totalCommission += sale.commissionAmountEur;
    existing.paidCommission += sale.commissionPaidEur;
    existing.remainingCommission += sale.commissionRemainingEur;
    existing.commissionFxDiff += sale.commissionFxDiffEur;
    byAgent.set(sale.agentId, existing);
  }

  return Array.from(byAgent.values()).sort((a, b) => b.totalCommission - a.totalCommission);
}

// ── Son Yapılan Satışlar (Satış Raporları) ─────────────────────────────────
// One row per CONTRACT (a sale transaction), newest contractDate first. A
// multi-apartment contract collapses to a single unified row with a combined
// apartment label ("D23, D38"), mirroring the ORTAK pattern used elsewhere; a
// legacy null-contract sale is its own single-apartment row.
export type RecentSaleRow = {
  key: string;
  contractDate: Date;
  contractNumber: string | null;
  projectName: string;
  unitNos: string;
  daireCount: number;
  customerName: string;
  salePriceEur: number;
  isOrtak: boolean;
  /** Satır parantezi: sözleşme para birimi + satış fiyatı o birimde. */
  currency: string;
  salePrice: number;
};

export function computeRecentSales(sales: SaleForReports[]): RecentSaleRow[] {
  const groups = new Map<
    string,
    {
      key: string;
      contractDate: Date;
      contractNumber: string | null;
      projects: Set<string>;
      units: Set<string>;
      customerName: string;
      salePriceEur: number;
      isOrtak: boolean;
      currency: string;
      salePrice: number;
    }
  >();

  for (const sale of sales) {
    const key = sale.contractId ?? `s:${sale.id}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        contractDate: sale.contractDate,
        contractNumber: sale.contractNumber ?? null,
        projects: new Set(),
        units: new Set(),
        customerName: sale.customerName,
        salePriceEur: 0,
        isOrtak: sale.paymentEntryMode === "ORTAK",
        currency: sale.currency,
        salePrice: 0,
      };
      groups.set(key, g);
    }
    g.projects.add(sale.projectName);
    g.units.add(sale.unitNo);
    g.salePriceEur += sale.salePriceEur;
    g.salePrice += sale.salePrice;
  }

  return Array.from(groups.values())
    .map((g) => ({
      key: g.key,
      contractDate: g.contractDate,
      contractNumber: g.contractNumber,
      projectName: [...g.projects].join(", "),
      unitNos: [...g.units].sort((a, b) => a.localeCompare(b, "tr")).join(", "),
      daireCount: g.units.size,
      customerName: g.customerName,
      salePriceEur: g.salePriceEur,
      isOrtak: g.isOrtak,
      currency: g.currency,
      salePrice: g.salePrice,
    }))
    .sort(
      (a, b) =>
        b.contractDate.getTime() - a.contractDate.getTime() ||
        (b.contractNumber ?? "").localeCompare(a.contractNumber ?? "")
    );
}

// ── Proje Bazlı Komisyon Özeti (Acente & Komisyon) ─────────────────────────
// Per-project commission owed/paid/remaining, gated on the SAME ACENTE_ILE rule
// as computePerAgentSummary / getAgentSalesWithCommission, so a stray-agentId
// direct/legacy sale never leaks commission. Summing every project's total
// equals summing every agent's total (both aggregate the same ACENTE_ILE set).
export type PerProjectCommissionRow = {
  projectId: string;
  projectName: string;
  salesCount: number;
  totalCommission: number;
  paidCommission: number;
  remainingCommission: number;
  commissionFxDiff: number;
};

export function computePerProjectCommission(
  sales: SaleForReports[]
): PerProjectCommissionRow[] {
  const byProject = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      salesCount: number;
      totalCommission: number;
      paidCommission: number;
      remainingCommission: number;
      commissionFxDiff: number;
    }
  >();

  for (const sale of sales) {
    if (sale.salesChannel !== "ACENTE_ILE") continue;
    const existing = byProject.get(sale.projectId) ?? {
      projectId: sale.projectId,
      projectName: sale.projectName,
      salesCount: 0,
      totalCommission: 0,
      paidCommission: 0,
      remainingCommission: 0,
      commissionFxDiff: 0,
    };
    existing.salesCount += 1;
    existing.totalCommission += sale.commissionAmountEur;
    existing.paidCommission += sale.commissionPaidEur;
    existing.remainingCommission += sale.commissionRemainingEur;
    existing.commissionFxDiff += sale.commissionFxDiffEur;
    byProject.set(sale.projectId, existing);
  }

  return Array.from(byProject.values()).sort((a, b) => b.totalCommission - a.totalCommission);
}

// The Satış Ekibi report breaks sales down by the Güncel Satış Temsilcisi
// (contract-level, 0..N people). The selector returns EVERY person a sale is
// credited to. TAM SAYIM (agreed with the user): a sale with several current reps
// counts FULLY in each rep's row — a row is that person's portfolio, so the rows
// are NOT additive (their sum can exceed the company total; no grand-total row is
// derived from them). `sharedCount` tells how many of a person's sales are shared.
export type PersonRef = { id: string; name: string };
export type PersonSelector = (sale: SaleForReports) => PersonRef[];

export function getCurrentSalesReps(sale: SaleForReports): PersonRef[] {
  return (sale.currentSalesReps ?? []).map((p) => ({
    id: p.id,
    name: p.isActive ? p.name : `${p.name} (pasif)`,
  }));
}

export function computePerPersonSummary(
  sales: SaleForReports[],
  getPerson: PersonSelector
) {
  const byPerson = new Map<
    string,
    {
      personId: string;
      personName: string;
      salesCount: number;
      // How many of salesCount are shared with other current reps (tam sayım).
      sharedCount: number;
      totalRevenueEur: number;
      totalBasePriceEur: number;
    }
  >();

  for (const sale of sales) {
    const people = getPerson(sale);
    if (people.length === 0) continue;
    const basePriceEur = derivePricing(toPricingSource(sale)).basePriceEur;
    for (const person of people) {
      const existing = byPerson.get(person.id) ?? {
        personId: person.id,
        personName: person.name,
        salesCount: 0,
        sharedCount: 0,
        totalRevenueEur: 0,
        totalBasePriceEur: 0,
      };
      existing.salesCount += 1;
      if (people.length > 1) existing.sharedCount += 1;
      existing.totalRevenueEur += sale.salePriceEur;
      existing.totalBasePriceEur += basePriceEur;
      byPerson.set(person.id, existing);
    }
  }

  return Array.from(byPerson.values()).sort(
    (a, b) => b.totalRevenueEur - a.totalRevenueEur
  );
}

function monthRange(offsetMonths: number) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 1);
  return { start, end };
}

export function computePersonMonthComparison(
  sales: SaleForReports[],
  getPerson: PersonSelector
) {
  const thisMonth = monthRange(0);
  const lastMonth = monthRange(-1);

  const byPerson = new Map<
    string,
    {
      personId: string;
      personName: string;
      thisMonthCount: number;
      thisMonthRevenue: number;
      lastMonthCount: number;
      lastMonthRevenue: number;
    }
  >();

  for (const sale of sales) {
    for (const person of getPerson(sale)) {
      const existing = byPerson.get(person.id) ?? {
        personId: person.id,
        personName: person.name,
        thisMonthCount: 0,
        thisMonthRevenue: 0,
        lastMonthCount: 0,
        lastMonthRevenue: 0,
      };
      if (sale.contractDate >= thisMonth.start && sale.contractDate < thisMonth.end) {
        existing.thisMonthCount += 1;
        existing.thisMonthRevenue += sale.salePriceEur;
      } else if (
        sale.contractDate >= lastMonth.start &&
        sale.contractDate < lastMonth.end
      ) {
        existing.lastMonthCount += 1;
        existing.lastMonthRevenue += sale.salePriceEur;
      }
      byPerson.set(person.id, existing);
    }
  }

  return Array.from(byPerson.values())
    .map((r) => ({
      ...r,
      revenueChangePercent:
        r.lastMonthRevenue > 0
          ? Math.round(
              ((r.thisMonthRevenue - r.lastMonthRevenue) / r.lastMonthRevenue) * 1000
            ) / 10
          : r.thisMonthRevenue > 0
            ? 100
            : 0,
    }))
    .sort((a, b) => b.thisMonthRevenue - a.thisMonthRevenue);
}

export function computePersonMonthlySeries(
  sales: SaleForReports[],
  getPerson: PersonSelector,
  monthsBack = 6
) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1), 1);
  const months: { key: string; label: string }[] = [];
  for (let i = 0; i < monthsBack; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    months.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  const monthIndex = new Map(months.map((m, i) => [m.key, i]));

  const personNames = new Map<string, string>();
  for (const sale of sales) {
    for (const person of getPerson(sale)) personNames.set(person.id, person.name);
  }

  const data: Record<string, string | number>[] = months.map((m) => ({
    label: m.label,
  }));
  const personIds = Array.from(personNames.keys());
  for (const row of data) {
    for (const personId of personIds) row[personId] = 0;
  }

  for (const sale of sales) {
    const key = `${sale.contractDate.getFullYear()}-${sale.contractDate.getMonth()}`;
    const idx = monthIndex.get(key);
    if (idx === undefined) continue;
    // Tam sayım — each current rep's series gets the full sale (not additive).
    for (const person of getPerson(sale)) {
      data[idx][person.id] = (Number(data[idx][person.id]) || 0) + sale.salePriceEur;
    }
  }

  const people = Array.from(personNames.entries()).map(([id, name]) => ({ id, name }));
  return { data, people };
}
