import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { formatEUR } from "@/lib/format";
import {
  computeInstallmentAllocations,
  isOverdueStatus,
} from "@/lib/installment-status";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { buildOrtakLedgers } from "@/lib/contract/ortak-report-ledgers";
import { Prisma, type Role } from "@/generated/prisma/client";

// Commission data is only exposed to numbers explicitly registered at
// FINANS/YONETICI level (see admin/actions.ts) — never to a bare legacy
// mapping (role: null below), since that predates per-number role
// assignment and defaults to the least-privileged behavior.
function canSeeCommissionData(role: Role | null): boolean {
  return role === "FINANS" || role === "YONETICI";
}
import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  computeOverdueCustomers,
  computeExpectedCollectionsByRange,
  computeRealizedCollections,
  computePerAgentSummary,
  saleOverdueAmount,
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

/**
 * Phone-to-company mapping for multi-tenant WhatsApp support. The
 * `whatsapp_authorizations` table (managed from the /admin panel) is the
 * only mapping mechanism — if it has any rows at all, an unmapped phone is
 * unauthorized. If it's empty (nothing has been added via /admin yet), the
 * bot falls back to the original single-tenant behavior (resolveCompany()
 * picks the first company), gated solely by WHATSAPP_AUTHORIZED_NUMBERS.
 */
export async function hasAnyCompanyMapping(): Promise<boolean> {
  return (await prisma.whatsAppAuthorization.count()) > 0;
}

export async function resolveCompany() {
  return prisma.company.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
}

async function resolveCompanyForPhone(
  phone: string
): Promise<{ company: { id: string; name: string }; role: Role | null } | null> {
  const dbAuth = await prisma.whatsAppAuthorization.findUnique({
    where: { phoneNumber: phone },
    select: { role: true, company: { select: { id: true, name: true } } },
  });
  if (dbAuth) return { company: dbAuth.company, role: dbAuth.role };

  if (await hasAnyCompanyMapping()) {
    // The table is in use (other numbers are mapped) but this one isn't.
    return null;
  }

  // Legacy single-tenant mode: WHATSAPP_AUTHORIZED_NUMBERS already gated
  // this sender in route.ts, so just serve the one company on record. No
  // per-number role was ever assigned here, so role stays null (least
  // privilege — no commission tool) until the number is migrated to an
  // explicit /admin registration.
  const company = await resolveCompany();
  return company ? { company, role: null } : null;
}

async function fetchSalesForReports(
  companyId: string,
  extraWhere: Prisma.SaleWhereInput = {}
): Promise<SaleForReports[]> {
  const sales = await prisma.sale.findMany({
    where: { companyId, status: "AKTIF", ...extraWhere },
    select: {
      id: true,
      contractId: true,
      contractDate: true,
      status: true,
      salesChannel: true,
      listPriceEur: true,
      companyDiscountEur: true,
      agentCommissionDiscountEur: true,
      salePriceEur: true,
      basePriceEur: true,
      commissionAmountEur: true,
      project: { select: { id: true, name: true } },
      apartment: { select: { type: true, unitNo: true } },
      // v2: buyer name(s) from the contract's uniform buyer list.
      contract: {
        select: {
          paymentEntryMode: true,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      agent: { select: { id: true, name: true, firmName: true } },
      salesRep: { select: { id: true, name: true } },
      installments: { select: { id: true, dueDate: true, amountEur: true } },
      collections: {
        select: { id: true, collectionDate: true, amountEur: true, paymentMethod: true },
        orderBy: { collectionDate: "desc" },
      },
      commissionPayments: { select: { amountEur: true } },
    },
  });

  // ORTAK contracts store installments/collections at the Contract level; the
  // per-Sale reads above miss them. Distribute them by price ratio so the bot's
  // answers (collected/remaining/overdue/expected + commission) match the app.
  const ortakLedgers = await buildOrtakLedgers(companyId, sales);

  return sales.map((s) => {
    const ledger =
      s.contract?.paymentEntryMode === "ORTAK" ? ortakLedgers.get(s.id) : undefined;
    const installments = ledger
      ? ledger.installments
      : s.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountEur: Number(i.amountEur),
        }));
    const collections = ledger
      ? ledger.collections
      : s.collections.map((c) => ({
          id: c.id,
          date: c.collectionDate,
          amountEur: Number(c.amountEur),
          paymentMethod: c.paymentMethod,
        }));
    const totalCollected = ledger
      ? ledger.totalCollected
      : s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0);

    return {
      id: s.id,
      contractDate: s.contractDate,
      status: s.status,
      salesChannel: s.salesChannel,
      listPriceEur: Number(s.listPriceEur),
      companyDiscountEur: Number(s.companyDiscountEur),
      agentCommissionDiscountEur: Number(s.agentCommissionDiscountEur),
      salePriceEur: Number(s.salePriceEur),
      basePriceEur: Number(s.basePriceEur),
      projectId: s.project.id,
      projectName: s.project.name,
      apartmentType: s.apartment.type,
      unitNo: s.apartment.unitNo,
      customerName: saleBuyerDisplayName(s),
      agentId: s.agent?.id ?? null,
      agentName: s.agent?.name ?? null,
      agentFirmName: s.agent?.firmName ?? null,
      salesRepId: s.salesRep?.id ?? null,
      salesRepName: s.salesRep?.name ?? null,
      commissionAmountEur: Number(s.commissionAmountEur),
      installments,
      collections,
      totalCollected,
      totalCommissionPaid: s.commissionPayments.reduce(
        (sum, c) => sum + Number(c.amountEur),
        0
      ),
    };
  });
}

// WhatsApp questions refer to projects/agents by name, not by their internal
// cuid, so each lookup tries an exact id match first and falls back to a
// name search.
async function resolveProjectId(companyId: string, value: string) {
  const byId = await prisma.project.findFirst({ where: { id: value, companyId } });
  if (byId) return byId.id;
  const byName = await prisma.project.findFirst({
    where: { companyId, name: { contains: value } },
  });
  return byName?.id ?? null;
}

async function resolveAgentId(companyId: string, value: string) {
  const byId = await prisma.agent.findFirst({ where: { id: value, companyId } });
  if (byId) return byId.id;
  const byName = await prisma.agent.findFirst({
    where: {
      companyId,
      OR: [{ name: { contains: value } }, { firmName: { contains: value } }],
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
      vadesiGecenTutar: formatEUR(c.overdueAmountEur),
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
    start: params.dateFrom ? new Date(params.dateFrom) : undefined,
    end: params.dateTo ? new Date(params.dateTo) : undefined,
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
      tutar: formatEUR(r.amountEur),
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
    contract: { customers: { some: { customer: { name: { contains: params.customerName } } } } },
  });
  if (sales.length === 0) {
    return { hata: `"${params.customerName}" adında bir müşteri bulunamadı.` };
  }
  return {
    sonuclar: sales.map((s) => {
      const remaining = s.salePriceEur - s.totalCollected;
      const { byId } = computeInstallmentAllocations(s.installments, s.totalCollected);
      // Vadesi geçen tutar = gecikmiş taksitlerin KALAN bakiyesi (FIFO dağıtımı).
      const overdue = s.installments.reduce((sum, i) => {
        const a = byId[i.id];
        return a && isOverdueStatus(a.status) ? sum + a.remaining : sum;
      }, 0);
      return {
        musteri: s.customerName,
        proje: s.projectName,
        daire: s.unitNo,
        satisFiyati: formatEUR(s.salePriceEur),
        tahsilEdilen: formatEUR(s.totalCollected),
        kalanBakiye: formatEUR(remaining),
        vadesiGecenTutar: formatEUR(overdue),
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
    { customerName: string; salesCount: number; totalSales: number; totalCollected: number; overdue: number }
  >();
  for (const sale of sales) {
    const existing = byCustomer.get(sale.customerName) ?? {
      customerName: sale.customerName,
      salesCount: 0,
      totalSales: 0,
      totalCollected: 0,
      overdue: 0,
    };
    existing.salesCount += 1;
    existing.totalSales += sale.salePriceEur;
    existing.totalCollected += sale.totalCollected;
    existing.overdue += saleOverdueAmount(sale);
    byCustomer.set(sale.customerName, existing);
  }

  const sortBy = params.sortBy ?? "balance";
  const rows = Array.from(byCustomer.values())
    .map((c) => ({ ...c, balance: c.totalSales - c.totalCollected }))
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
      ...(params.type ? { type: { contains: params.type } } : {}),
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

async function toolResult(fn: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await fn());
  } catch (e) {
    return JSON.stringify({
      hata: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu.",
    });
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

export async function answerWhatsAppQuestion(question: string, phone: string): Promise<string> {
  try {
    const resolved = await resolveCompanyForPhone(phone);
    if (!resolved) {
      return (await hasAnyCompanyMapping())
        ? "Bu numara için yetkili bir şirket bulunamadı."
        : "Şu anda kayıtlı bir şirket bulunamadı.";
    }
    const { company, role } = resolved;

    const today = new Date().toISOString().slice(0, 10);

    const finalMessage = await anthropic.beta.messages.toolRunner({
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
    });

    const textBlock = finalMessage.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );
    return textBlock?.text.trim() || "Bir cevap oluşturulamadı, lütfen tekrar deneyin.";
  } catch (e) {
    return e instanceof Error
      ? `Bir hata oluştu: ${e.message}`
      : "Beklenmeyen bir hata oluştu.";
  }
}
