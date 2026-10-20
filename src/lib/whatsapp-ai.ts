import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { formatEUR } from "@/lib/format";
import { EUR, formatMoney } from "@/lib/money";
import { loadSalesForReports } from "@/lib/reports/sales-for-reports";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";
import { Prisma, type Role } from "@/generated/prisma/client";
import { errorSummary, maskPhone } from "@/lib/log-safe";
import { canSeeCommissionData, resolveWhatsAppAccess, type WhatsAppAccess } from "@/lib/whatsapp-access";
import { createAuditLog } from "@/lib/audit-log";
import { consumeCompanyDailyBudget, WHATSAPP_BUDGET_MESSAGE } from "@/lib/whatsapp-limits";

/**
 * Sent to the WhatsApp user whenever answering fails. Raw error messages never
 * leave the server (they can carry internal details); the real error is logged
 * via errorSummary (name + code only).
 */
export const WHATSAPP_FALLBACK_MESSAGE =
  "Şu anda yanıt veremiyorum, lütfen biraz sonra tekrar deneyin.";

/** Sent when the answer hit the tool-loop cap or the wall-clock limit. */
export const WHATSAPP_INCOMPLETE_MESSAGE =
  "Bu soruyu zamanında yanıtlayamadım. Lütfen soruyu daha kısa veya belirli yazıp tekrar deneyin.";

// The reply is returned synchronously as TwiML, so the whole answer must finish
// well inside Twilio's ~15 s webhook timeout (DB lookups + Twilio round trip
// included): at most MAX_TOOL_ITERATIONS model requests and ANSWER_TIMEOUT_MS
// wall clock, then WHATSAPP_INCOMPLETE_MESSAGE.
export const MAX_TOOL_ITERATIONS = 5;
export const ANSWER_TIMEOUT_MS = 11_000;

class AnswerTimeoutError extends Error {
  name = "AnswerTimeoutError";
}

import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  computeOverdueCustomers,
  computeExpectedCollectionsByRange,
  computeRealizedCollections,
  computePerAgentSummary,
  saleOverdueAmount,
  saleOverdueContract,
  MONTH_LABELS,
  type SaleForReports,
} from "@/app/(app)/raporlar/aggregations";

const anthropic = new Anthropic();

const SYSTEM_PROMPT = `Sen FORA emlak finans portalının asistanısın. Şirketin gayrimenkul
işiyle ilgili HERHANGİ bir soruyu, elindeki araçları kullanarak yanıtlayabilirsin: satışlar,
tahsilatlar, müşteriler, daire durumu, acente komisyonları, geçmiş dönem karşılaştırmaları ve
satış tahminleri dahil. Sadece yetkili kullanıcıların sorularını yanıtla, veritabanından
güncel bilgi çek ve Türkçe cevap ver.

Karmaşık veya birden çok boyutlu sorular için birden fazla aracı art arda ya da birlikte
çağırmaktan çekinme (örneğin bir projenin satış özetini, tahsilat durumunu ve müsait daire
sayısını aynı anda sorgulayabilirsin). Trend, büyüme veya tahmin içeren sorularda
get_sales_forecast ve get_historical_comparison araçlarını kullan; bunlar geçmiş verilere
dayanan basit hesaplamalardır, istatistiksel bir model değildir — sonuçları paylaşırken
araçların döndürdüğü güven/uyarı notunu da kullanıcıya ilet. Analitik sorularda yalnızca
sayıları sıralamakla yetinme, verilerden çıkan anlamlı gözlemleri de kısaca paylaş.`;

/** Reply for any number that is not served (unknown, unlinked, user inactive/SATIS). */
export const WHATSAPP_UNAUTHORIZED_MESSAGE = "Bu numara için yetkili bir şirket bulunamadı.";

// Satır bazlı tutar: raporlarla aynı — EUR + EUR dışı sözleşmede "(120.000 USD)".
// Toplamlar yalnız EUR (farklı birimler toplanmaz).
function eurWithContract(eur: number, value: number, currency: string): string {
  if (currency === EUR) return formatEUR(eur);
  return `${formatEUR(eur)} (${formatMoney(value, currency)})`;
}

// Tek yükleyici (src/lib/reports/sales-for-reports.ts) — Raporlar/Genel Bakış ile
// AYNI EUR çevirisi ve ORTAK dağıtımı; bot yalnız AKTIF satışları görür.
function fetchSalesForReports(
  companyId: string,
  extraWhere: Prisma.SaleWhereInput = {}
): Promise<SaleForReports[]> {
  return loadSalesForReports(companyId, { status: "AKTIF", ...extraWhere });
}

// WhatsApp questions refer to projects/agents by name, not by their internal
// cuid, so each lookup tries an exact id match first and falls back to a
// name search.
async function resolveProjectId(companyId: string, value: string) {
  const byId = await prisma.project.findFirst({ where: { id: value, companyId } });
  if (byId) return byId.id;
  const byName = await prisma.project.findFirst({
    where: { companyId, name: { contains: value, mode: "insensitive" } },
  });
  return byName?.id ?? null;
}

async function resolveAgentId(companyId: string, value: string) {
  const byId = await prisma.agent.findFirst({ where: { id: value, companyId } });
  if (byId) return byId.id;
  const byName = await prisma.agent.findFirst({
    where: {
      companyId,
      OR: [
        { name: { contains: value, mode: "insensitive" } },
        { firmName: { contains: value, mode: "insensitive" } },
      ],
    },
  });
  return byName?.id ?? null;
}

type SalesSummaryParams = { projectId?: string; dateFrom?: string; dateTo?: string };

export async function querySalesSummary(companyId: string, params: SalesSummaryParams) {
  const where: Prisma.SaleWhereInput = {};
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    where.projectId = resolved;
  }
  if (params.dateFrom || params.dateTo) {
    where.contractDate = {
      // `lte` must land on END-of-day, else a same-day range excludes sales
      // whose contractDate carries a time component (see date-range.ts).
      ...(params.dateFrom ? { gte: parseRangeStart(params.dateFrom) } : {}),
      ...(params.dateTo ? { lte: parseRangeEnd(params.dateTo) } : {}),
    };
  }
  const sales = await fetchSalesForReports(companyId, where);
  const totals = computeDashboardTotals(sales);
  const perProject = computePerProjectDashboardSummary(sales);
  return {
    toplamSatisSayisi: totals.totalSalesCount,
    toplamCiro: formatEUR(totals.totalRevenueEur),
    toplamTahsilat: formatEUR(totals.totalCollectedEur),
    kalanAlacak: formatEUR(totals.totalRemainingEur),
    vadesiGecmisTutar: formatEUR(totals.totalOverdueEur),
    tahsilatOrani: `%${totals.collectedPercent}`,
    projeBazinda: perProject.map((p) => ({
      proje: p.projectName,
      satisSayisi: p.salesCount,
      ciro: formatEUR(p.totalRevenueEur),
      tahsilEdilen: formatEUR(p.collectedEur),
      tahsilatOrani: `%${p.collectedPercent}`,
      kalan: formatEUR(p.remainingEur),
    })),
  };
}

type InstallmentsScheduleParams = { months?: number; projectId?: string };

export async function queryInstallmentsSchedule(
  companyId: string,
  params: InstallmentsScheduleParams
) {
  const where: Prisma.SaleWhereInput = {};
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    where.projectId = resolved;
  }
  const sales = await fetchSalesForReports(companyId, where);
  const monthsCount = Math.min(
    params.months && params.months > 0 ? params.months : 12,
    60
  );
  const start = new Date();
  const end = new Date(start.getFullYear(), start.getMonth() + monthsCount, 1);
  const schedule = computeExpectedCollectionsByRange(sales, start, end);
  return {
    donem: `${monthsCount} ay`,
    aylikOdemePlani: schedule.map((s) => ({ ay: s.label, tutar: formatEUR(s.amount) })),
  };
}

type OverdueCustomersParams = { projectId?: string };

export async function queryOverdueCustomers(
  companyId: string,
  params: OverdueCustomersParams
) {
  const where: Prisma.SaleWhereInput = {};
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    where.projectId = resolved;
  }
  const sales = await fetchSalesForReports(companyId, where);
  const overdue = computeOverdueCustomers(sales);
  return {
    vadesiGecenMusteriSayisi: overdue.length,
    musteriler: overdue.slice(0, 20).map((c) => ({
      musteri: c.customerName,
      proje: c.projectName,
      daire: c.unitNo,
      vadesiGecenTutar: eurWithContract(c.overdueAmountEur, c.overdueAmount, c.currency),
    })),
  };
}

type CollectionSummaryParams = { projectId?: string; dateFrom?: string; dateTo?: string };

export async function queryCollectionSummary(
  companyId: string,
  params: CollectionSummaryParams
) {
  const where: Prisma.SaleWhereInput = {};
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    where.projectId = resolved;
  }
  const sales = await fetchSalesForReports(companyId, where);
  const rows = computeRealizedCollections(sales, {
    // Çıplak YYYY-MM-DD → Türkiye günü; bitiş günü dahil (date-range.ts).
    start: params.dateFrom ? parseRangeStart(params.dateFrom) : undefined,
    end: params.dateTo ? parseRangeEnd(params.dateTo) : undefined,
  });
  const totalAmount = rows.reduce((sum, r) => sum + r.amountEur, 0);
  const cashTotal = rows
    .filter((r) => r.paymentMethod === "NAKIT")
    .reduce((sum, r) => sum + r.amountEur, 0);
  const bankTotal = rows
    .filter((r) => r.paymentMethod === "BANKA")
    .reduce((sum, r) => sum + r.amountEur, 0);
  return {
    tahsilatSayisi: rows.length,
    toplamTahsilat: formatEUR(totalAmount),
    nakitToplam: formatEUR(cashTotal),
    bankaToplam: formatEUR(bankTotal),
    sonTahsilatlar: rows.slice(0, 10).map((r) => ({
      tarih: r.date.toLocaleDateString("tr-TR"),
      musteri: r.customerName,
      proje: r.projectName,
      tutar: eurWithContract(r.amountEur, r.contractAmount, r.currency),
      yontem: r.paymentMethod === "BANKA" ? "Banka" : "Nakit",
    })),
  };
}

type AgentCommissionSummaryParams = { agentId?: string };

export async function queryAgentCommissionSummary(
  companyId: string,
  params: AgentCommissionSummaryParams
) {
  const where: Prisma.SaleWhereInput = {};
  if (params.agentId) {
    const resolved = await resolveAgentId(companyId, params.agentId);
    if (!resolved) return { hata: `"${params.agentId}" adında bir acente bulunamadı.` };
    where.agentId = resolved;
  }
  const sales = await fetchSalesForReports(companyId, where);
  const perAgent = computePerAgentSummary(sales);
  return {
    emlakcilar: perAgent.map((a) => ({
      emlakci: a.agentName,
      firma: a.firmName,
      satisSayisi: a.salesCount,
      toplamSatis: formatEUR(a.totalSalesEur),
      toplamKomisyon: formatEUR(a.totalCommission),
      odenenKomisyon: formatEUR(a.paidCommission),
      kalanKomisyon: formatEUR(a.remainingCommission),
    })),
  };
}

type CustomerBalanceParams = { customerName?: string };

export async function queryCustomerBalance(
  companyId: string,
  params: CustomerBalanceParams
) {
  if (!params.customerName || !params.customerName.trim()) {
    return { hata: "Lütfen bir müşteri adı belirtin." };
  }
  // Name LOOKUP → match any contract buyer's name (ContractCustomer, v2's uniform
  // list). This is a per-sale listing for that customer (not a cross-customer sum),
  // so including co-owned sales here can't double-count.
  const sales = await fetchSalesForReports(companyId, {
    contract: { customers: { some: { customer: { name: { contains: params.customerName, mode: "insensitive" } } } } },
  });
  if (sales.length === 0) {
    return { hata: `"${params.customerName}" adında bir müşteri bulunamadı.` };
  }
  return {
    sonuclar: sales.map((s) => {
      // Kalan ve vadesi geçen: sözleşme biriminde hesaplanıp sözleşme kuruyla EUR
      // (yükleyici + saleOverdueAmount); tahsil edilen gerçek EUR.
      const remaining = s.remainingEur;
      const overdue = saleOverdueAmount(s);
      return {
        musteri: s.customerName,
        proje: s.projectName,
        daire: s.unitNo,
        satisFiyati: eurWithContract(s.salePriceEur, s.salePrice, s.currency),
        tahsilEdilen: eurWithContract(s.collectedEur, s.collectedContract, s.currency),
        kalanBakiye: eurWithContract(remaining, s.remaining, s.currency),
        vadesiGecenTutar: eurWithContract(overdue, saleOverdueContract(s), s.currency),
        sozlesmeTarihi: s.contractDate.toLocaleDateString("tr-TR"),
      };
    }),
  };
}

type SalesForecastParams = { monthsAhead?: number; projectId?: string };

// Simple heuristic forecast, not a statistical model: trailing-12-month
// month-over-month average growth rate applied to a 3-month moving average
// baseline. Deliberately conservative — the response always carries a
// confidence note so the LLM (and ultimately the user) doesn't overstate it.
export async function querySalesForecast(companyId: string, params: SalesForecastParams) {
  let projectName = "Tüm projeler";
  const where: Prisma.SaleWhereInput = {};
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    where.projectId = resolved;
    const project = await prisma.project.findUnique({ where: { id: resolved }, select: { name: true } });
    projectName = project?.name ?? projectName;
  }

  const sales = await fetchSalesForReports(companyId, where);
  const monthsAhead = Math.min(Math.max(params.monthsAhead ?? 3, 1), 12);

  const now = new Date();
  const rangeStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(rangeStart.getFullYear(), rangeStart.getMonth() + i, 1);
    return {
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
      count: 0,
      revenue: 0,
    };
  });
  const indexByKey = new Map(months.map((m, i) => [m.key, i]));

  for (const sale of sales) {
    const key = `${sale.contractDate.getFullYear()}-${sale.contractDate.getMonth()}`;
    const idx = indexByKey.get(key);
    if (idx === undefined) continue;
    months[idx].count += 1;
    months[idx].revenue += sale.salePriceEur;
  }

  if (months.every((m) => m.count === 0)) {
    return { hata: "Tahmin için yeterli geçmiş satış verisi bulunamadı." };
  }

  const growthRates: number[] = [];
  for (let i = 1; i < months.length; i++) {
    if (months[i - 1].revenue > 0) {
      growthRates.push((months[i].revenue - months[i - 1].revenue) / months[i - 1].revenue);
    }
  }
  const avgGrowthRate =
    growthRates.length > 0 ? growthRates.reduce((a, b) => a + b, 0) / growthRates.length : 0;

  const last3 = months.slice(-3);
  let projectedRevenue = last3.reduce((sum, m) => sum + m.revenue, 0) / last3.length;
  let projectedCount = last3.reduce((sum, m) => sum + m.count, 0) / last3.length;

  const forecast: { ay: string; tahminiSatisAdedi: number; tahminiCiro: string }[] = [];
  for (let i = 1; i <= monthsAhead; i++) {
    projectedRevenue = Math.max(0, projectedRevenue * (1 + avgGrowthRate));
    projectedCount = Math.max(0, projectedCount * (1 + avgGrowthRate));
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    forecast.push({
      ay: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
      tahminiSatisAdedi: Math.round(projectedCount),
      tahminiCiro: formatEUR(projectedRevenue),
    });
  }

  return {
    proje: projectName,
    sonOnIkiAy: months.map((m) => ({ ay: m.label, satisAdedi: m.count, ciro: formatEUR(m.revenue) })),
    ortalamaAylikBuyumeOrani: `%${Math.round(avgGrowthRate * 1000) / 10}`,
    tahmin: forecast,
    guvenNotu:
      "Bu tahmin, son 12 ayın satış verilerine dayanan basit bir hareketli ortalama ve " +
      "büyüme oranı hesaplamasıdır; istatistiksel bir model değildir. Mevsimsellik ve " +
      "küçük örneklem gibi etkenler hesaba katılmamıştır, gerçek sonuçlar önemli ölçüde " +
      "farklılık gösterebilir.",
  };
}

type HistoricalComparisonParams = { month: number; year?: number };

export async function queryHistoricalComparison(
  companyId: string,
  params: HistoricalComparisonParams
) {
  if (!params.month || params.month < 1 || params.month > 12) {
    return { hata: "Lütfen 1 ile 12 arasında bir ay numarası belirtin." };
  }
  const monthIndex = params.month - 1;

  const sales = await fetchSalesForReports(companyId, {});
  const byYear = new Map<number, { count: number; revenue: number }>();
  for (const sale of sales) {
    if (sale.contractDate.getMonth() !== monthIndex) continue;
    const year = sale.contractDate.getFullYear();
    const existing = byYear.get(year) ?? { count: 0, revenue: 0 };
    existing.count += 1;
    existing.revenue += sale.salePriceEur;
    byYear.set(year, existing);
  }

  let years = Array.from(byYear.keys()).sort((a, b) => a - b);
  const targetYear = params.year;
  if (targetYear) {
    years = years.filter((y) => y === targetYear || y === targetYear - 1);
  }

  if (years.length === 0) {
    return { hata: `${MONTH_LABELS[monthIndex]} ayı için geçmiş satış verisi bulunamadı.` };
  }

  const rows = years.map((year, i) => {
    const data = byYear.get(year)!;
    const prevData = i > 0 ? byYear.get(years[i - 1]) : undefined;
    const growthPercent =
      prevData && prevData.revenue > 0
        ? Math.round(((data.revenue - prevData.revenue) / prevData.revenue) * 1000) / 10
        : null;
    return {
      yil: year,
      satisAdedi: data.count,
      ciro: formatEUR(data.revenue),
      oncekiYilaGoreBuyume: growthPercent === null ? "—" : `%${growthPercent}`,
    };
  });

  return { ay: MONTH_LABELS[monthIndex], karsilastirma: rows };
}

type ProjectSummaryParams = { projectId?: string };

export async function queryProjectSummary(companyId: string, params: ProjectSummaryParams) {
  let projectIds: string[] | undefined;
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    projectIds = [resolved];
  }

  const projects = await prisma.project.findMany({
    where: { companyId, ...(projectIds ? { id: { in: projectIds } } : {}) },
    select: { id: true, name: true, apartments: { select: { status: true } } },
  });
  if (projects.length === 0) {
    return { hata: "Proje bulunamadı." };
  }

  const sales = await fetchSalesForReports(
    companyId,
    projectIds ? { projectId: { in: projectIds } } : {}
  );
  const salesByProject = new Map<string, SaleForReports[]>();
  for (const sale of sales) {
    const list = salesByProject.get(sale.projectId) ?? [];
    list.push(sale);
    salesByProject.set(sale.projectId, list);
  }

  return {
    projeler: projects.map((project) => {
      const totals = computeDashboardTotals(salesByProject.get(project.id) ?? []);
      return {
        proje: project.name,
        toplamDaire: project.apartments.length,
        satilan: project.apartments.filter((a) => a.status === "SATILDI").length,
        musait: project.apartments.filter((a) => a.status === "MUSAIT").length,
        rezerve: project.apartments.filter((a) => a.status === "REZERVE").length,
        ciro: formatEUR(totals.totalRevenueEur),
        tahsilEdilen: formatEUR(totals.totalCollectedEur),
        tahsilatOrani: `%${totals.collectedPercent}`,
        kalanAlacak: formatEUR(totals.totalRemainingEur),
      };
    }),
  };
}

type TopCustomersParams = { limit?: number; sortBy?: "balance" | "overdue" | "sales" };

export async function queryTopCustomers(companyId: string, params: TopCustomersParams) {
  const sales = await fetchSalesForReports(companyId, {});
  if (sales.length === 0) {
    return { hata: "Müşteri verisi bulunamadı." };
  }

  // Aggregated by customer name (not id) — matches the existing
  // queryCustomerBalance convention, since SaleForReports doesn't carry a
  // customerId (only two-different-customers-sharing-a-name would collide,
  // an accepted edge case already present in queryCustomerBalance).
  const byCustomer = new Map<
    string,
    { customerName: string; salesCount: number; totalSales: number; balance: number; overdue: number }
  >();
  for (const sale of sales) {
    const existing = byCustomer.get(sale.customerName) ?? {
      customerName: sale.customerName,
      salesCount: 0,
      totalSales: 0,
      balance: 0,
      overdue: 0,
    };
    existing.salesCount += 1;
    existing.totalSales += sale.salePriceEur;
    // Kalan bakiye (EUR, sözleşme kuruyla) — satış − tahsilat DEĞİL (kur farkı).
    existing.balance += sale.remainingEur;
    existing.overdue += saleOverdueAmount(sale);
    byCustomer.set(sale.customerName, existing);
  }

  const sortBy = params.sortBy ?? "balance";
  const rows = Array.from(byCustomer.values())
    .sort((a, b) => {
      if (sortBy === "overdue") return b.overdue - a.overdue;
      if (sortBy === "sales") return b.totalSales - a.totalSales;
      return b.balance - a.balance;
    });

  const limit = Math.min(Math.max(params.limit ?? 10, 1), 50);
  const sortLabel =
    sortBy === "overdue"
      ? "Vadesi geçen tutara göre"
      : sortBy === "sales"
        ? "Toplam satış tutarına göre"
        : "Kalan bakiyeye göre";

  return {
    siralamaOlcutu: sortLabel,
    musteriler: rows.slice(0, limit).map((c) => ({
      musteri: c.customerName,
      satisAdedi: c.salesCount,
      toplamSatis: formatEUR(c.totalSales),
      kalanBakiye: formatEUR(c.balance),
      vadesiGecenTutar: formatEUR(c.overdue),
    })),
  };
}

type ApartmentAvailabilityParams = { projectId?: string; type?: string };

export async function queryApartmentAvailability(
  companyId: string,
  params: ApartmentAvailabilityParams
) {
  let projectId: string | undefined;
  if (params.projectId) {
    const resolved = await resolveProjectId(companyId, params.projectId);
    if (!resolved) return { hata: `"${params.projectId}" adında bir proje bulunamadı.` };
    projectId = resolved;
  }

  const apartments = await prisma.apartment.findMany({
    where: {
      status: "MUSAIT",
      project: { companyId, ...(projectId ? { id: projectId } : {}) },
      ...(params.type ? { type: { contains: params.type, mode: "insensitive" } } : {}),
    },
    select: {
      unitNo: true,
      floor: true,
      type: true,
      areaM2: true,
      project: { select: { name: true } },
    },
    orderBy: [{ project: { name: "asc" } }, { floor: "asc" }, { unitNo: "asc" }],
  });

  if (apartments.length === 0) {
    return { hata: "Belirtilen kriterlere uygun müsait daire bulunamadı." };
  }

  const byGroup = new Map<string, number>();
  for (const apt of apartments) {
    const key = `${apt.project.name} - ${apt.type}`;
    byGroup.set(key, (byGroup.get(key) ?? 0) + 1);
  }

  return {
    toplamMusaitDaire: apartments.length,
    projeVeTipeGoreDagilim: Array.from(byGroup.entries()).map(([grup, adet]) => ({ grup, adet })),
    daireler: apartments.slice(0, 30).map((a) => ({
      proje: a.project.name,
      daireNo: a.unitNo,
      kat: a.floor,
      tip: a.type,
      alan: `${Number(a.areaM2)} m²`,
    })),
  };
}

// A failing tool returns a generic result to the model (which may quote it to
// the user) — never the raw error message.
async function toolResult(fn: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await fn());
  } catch (e) {
    console.error("[whatsapp-asistan] araç hatası:", errorSummary(e));
    return JSON.stringify({ hata: "Bu veri şu anda alınamadı." });
  }
}

function buildTools(companyId: string, role: Role | null) {
  const get_sales_summary = betaZodTool({
    name: "get_sales_summary",
    description:
      "Satış özetini döner: toplam satış sayısı, ciro, tahsilat, kalan alacak ve " +
      "vadesi geçmiş tutar; proje bazında kırılım dahil.",
    inputSchema: z.object({
      projectId: z
        .string()
        .optional()
        .describe("Proje adı veya ID'si (opsiyonel, belirtilmezse tüm projeler)"),
      dateFrom: z.string().optional().describe("Sözleşme başlangıç tarihi (YYYY-MM-DD)"),
      dateTo: z.string().optional().describe("Sözleşme bitiş tarihi (YYYY-MM-DD)"),
    }),
    run: (input) => toolResult(() => querySalesSummary(companyId, input)),
  });

  const get_installments_schedule = betaZodTool({
    name: "get_installments_schedule",
    description:
      "Önümüzdeki aylara ait, henüz tahsil edilmemiş taksit ödeme planını aylık " +
      "toplamlar halinde döner.",
    inputSchema: z.object({
      months: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Kaç ay ileriye bakılacağı (varsayılan 12, en fazla 60)"),
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
    }),
    run: (input) => toolResult(() => queryInstallmentsSchedule(companyId, input)),
  });

  const get_overdue_customers = betaZodTool({
    name: "get_overdue_customers",
    description: "Vadesi geçmiş ödemesi olan müşterilerin listesini döner.",
    inputSchema: z.object({
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
    }),
    run: (input) => toolResult(() => queryOverdueCustomers(companyId, input)),
  });

  const get_collection_summary = betaZodTool({
    name: "get_collection_summary",
    description:
      "Gerçekleşen tahsilatların özetini döner: toplam, nakit/banka kırılımı ve " +
      "en son tahsilatlar.",
    inputSchema: z.object({
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
      dateFrom: z.string().optional().describe("Tahsilat başlangıç tarihi (YYYY-MM-DD)"),
      dateTo: z.string().optional().describe("Tahsilat bitiş tarihi (YYYY-MM-DD)"),
    }),
    run: (input) => toolResult(() => queryCollectionSummary(companyId, input)),
  });

  const get_agent_commission_summary = betaZodTool({
    name: "get_agent_commission_summary",
    description:
      "Acente komisyon özetini döner: satış adedi, toplam/ödenen/kalan komisyon. " +
      "Acente belirtilmezse tüm acenteler için özet döner.",
    inputSchema: z.object({
      agentId: z
        .string()
        .optional()
        .describe("Acentenin adı, firma adı veya ID'si (opsiyonel)"),
    }),
    run: (input) => toolResult(() => queryAgentCommissionSummary(companyId, input)),
  });

  const get_customer_balance = betaZodTool({
    name: "get_customer_balance",
    description:
      "Belirli bir müşterinin satış(lar)ına ait bakiye bilgisini döner: satış " +
      "fiyatı, tahsil edilen, kalan bakiye ve vadesi geçmiş tutar.",
    inputSchema: z.object({
      customerName: z.string().optional().describe("Müşteri adı (tam veya kısmi)"),
    }),
    run: (input) => toolResult(() => queryCustomerBalance(companyId, input)),
  });

  const get_sales_forecast = betaZodTool({
    name: "get_sales_forecast",
    description:
      "Son 12 ayın satış trendine (hareketli ortalama ve büyüme oranı) dayanarak " +
      "gelecek aylar için basit bir satış/ciro tahmini döner. Bir güven notu içerir; " +
      "istatistiksel bir model değildir.",
    inputSchema: z.object({
      monthsAhead: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Kaç ay ileriye tahmin yapılacağı (varsayılan 3, en fazla 12)"),
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
    }),
    run: (input) => toolResult(() => querySalesForecast(companyId, input)),
  });

  const get_historical_comparison = betaZodTool({
    name: "get_historical_comparison",
    description:
      "Belirli bir ayı (ör. Ocak) farklı yıllar arasında karşılaştırır ve yıldan " +
      "yıla (YoY) büyüme oranlarını döner.",
    inputSchema: z.object({
      month: z.number().int().min(1).max(12).describe("Ay numarası (1-12, 1=Ocak)"),
      year: z
        .number()
        .int()
        .optional()
        .describe(
          "Belirli bir yıl (opsiyonel) — verilirse sadece o yıl ve bir önceki yıl karşılaştırılır, " +
            "verilmezse verideki tüm yıllar karşılaştırılır"
        ),
    }),
    run: (input) => toolResult(() => queryHistoricalComparison(companyId, input)),
  });

  const get_project_summary = betaZodTool({
    name: "get_project_summary",
    description:
      "Proje(ler) için tam bir özet döner: toplam/satılan/müsait/rezerve daire " +
      "sayısı, ciro, tahsilat oranı ve kalan alacak. Proje belirtilmezse tüm " +
      "projeler için döner.",
    inputSchema: z.object({
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
    }),
    run: (input) => toolResult(() => queryProjectSummary(companyId, input)),
  });

  const get_top_customers = betaZodTool({
    name: "get_top_customers",
    description:
      "En yüksek kalan bakiyeye, en fazla vadesi geçen tutara veya en büyük satış " +
      "tutarına sahip müşterileri sıralar.",
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Kaç müşteri döneceği (varsayılan 10, en fazla 50)"),
      sortBy: z
        .enum(["balance", "overdue", "sales"])
        .optional()
        .describe(
          "Sıralama ölçütü: balance (kalan bakiye, varsayılan), overdue (vadesi geçen " +
            "tutar) veya sales (toplam satış tutarı)"
        ),
    }),
    run: (input) => toolResult(() => queryTopCustomers(companyId, input)),
  });

  const get_apartment_availability = betaZodTool({
    name: "get_apartment_availability",
    description: "Proje ve/veya tipe göre müsait (satılmamış) daireleri listeler.",
    inputSchema: z.object({
      projectId: z.string().optional().describe("Proje adı veya ID'si (opsiyonel)"),
      type: z.string().optional().describe("Daire tipi, ör. '2+1' (opsiyonel, kısmi eşleşme)"),
    }),
    run: (input) => toolResult(() => queryApartmentAvailability(companyId, input)),
  });

  return [
    get_sales_summary,
    get_installments_schedule,
    get_overdue_customers,
    get_collection_summary,
    get_customer_balance,
    get_sales_forecast,
    get_historical_comparison,
    get_project_summary,
    get_top_customers,
    get_apartment_availability,
    ...(canSeeCommissionData(role) ? [get_agent_commission_summary] : []),
  ];
}

type QuestionOutcome = "answered" | "budget_limited" | "tool_limit" | "timeout" | "error";

// One audit row per question of a served number — metadata only (who, masked
// phone, outcome, duration), NEVER the question or answer text. The daily usage
// counter (whatsapp_daily_usage) only counts per company; this says who asked
// and how it ended. Silent (already-notified) limit hits write no row.
async function auditQuestion(access: WhatsAppAccess, phone: string, outcome: QuestionOutcome, startedAt: number) {
  await createAuditLog({
    companyId: access.company.id,
    userId: access.user.id,
    userEmail: access.user.email,
    userRole: access.role,
    action: "WHATSAPP_QUESTION",
    entityType: "WHATSAPP",
    entityName: maskPhone(phone),
    metadata: { phone: maskPhone(phone), outcome, durationMs: Date.now() - startedAt },
  });
}

/**
 * The reply text for one inbound message, or null for "send no reply" (a limit
 * notice already went out in this window).
 */
export async function answerWhatsAppQuestion(question: string, phone: string): Promise<string | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  let access: WhatsAppAccess | null = null;
  let outcome: QuestionOutcome | null = null;
  try {
    access = await resolveWhatsAppAccess(phone);
    if (!access) return WHATSAPP_UNAUTHORIZED_MESSAGE;
    const { company, role } = access;

    const budget = await consumeCompanyDailyBudget(company.id, phone);
    if (budget.limited) {
      if (budget.notify) {
        outcome = "budget_limited";
        console.warn(`[whatsapp-asistan] şirket günlük soru sınırı doldu (${maskPhone(phone)})`);
      }
      return budget.notify ? WHATSAPP_BUDGET_MESSAGE : null;
    }

    const today = new Date().toISOString().slice(0, 10);

    // The abort cancels the in-flight model request; the race also covers time
    // spent inside a (read-only) tool, which the signal cannot interrupt.
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new AnswerTimeoutError());
        controller.abort();
      }, ANSWER_TIMEOUT_MS);
    });

    const runner = anthropic.beta.messages.toolRunner(
      {
        max_iterations: MAX_TOOL_ITERATIONS,
        model: "claude-sonnet-5",
        max_tokens: 1024,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        system: SYSTEM_PROMPT,
        tools: buildTools(company.id, role),
        messages: [
          {
            role: "user",
            content:
              `Şirket: ${company.name}. Bugünün tarihi: ${today}.\n` +
              `Soruyu yanıtlamak için uygun aracı/araçları çağır, sonra sonuçlara ` +
              `dayanarak Türkçe cevap ver. Bu bir WhatsApp mesajı olduğu için markdown ` +
              `kullanma, düz metin ve kısa paragraflar kullan.\n\n` +
              `Kullanıcının sorusu: ${question}`,
          },
        ],
      },
      { signal: controller.signal }
    );
    const finalMessage = await Promise.race([runner, timedOut]);

    // Still asking for tools after MAX_TOOL_ITERATIONS → the loop was cut off.
    if (finalMessage.stop_reason === "tool_use") {
      outcome = "tool_limit";
      console.warn(`[whatsapp-asistan] araç döngüsü sınırına ulaşıldı (${maskPhone(phone)})`);
      return WHATSAPP_INCOMPLETE_MESSAGE;
    }
    outcome = "answered";
    const textBlock = finalMessage.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );
    return textBlock?.text.trim() || "Bir cevap oluşturulamadı, lütfen tekrar deneyin.";
  } catch (e) {
    if (e instanceof AnswerTimeoutError) {
      outcome = "timeout";
      console.warn(`[whatsapp-asistan] yanıt süresi aşıldı (${maskPhone(phone)})`);
      return WHATSAPP_INCOMPLETE_MESSAGE;
    }
    outcome = "error";
    console.error("[whatsapp-asistan] yanıt üretilemedi:", errorSummary(e));
    return WHATSAPP_FALLBACK_MESSAGE;
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (access && outcome) await auditQuestion(access, phone, outcome, startedAt);
  }
}
