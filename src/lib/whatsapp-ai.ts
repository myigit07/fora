import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { formatEUR } from "@/lib/format";
import { computeInstallmentStatuses } from "@/lib/installment-status";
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
  type SaleForReports,
} from "@/app/(app)/raporlar/aggregations";

const anthropic = new Anthropic();

const SYSTEM_PROMPT = `Sen FORA emlak finans portalının asistanısın.
Sadece yetkili kullanıcıların sorularını yanıtla.
Veritabanından bilgi çek ve Türkçe cevap ver.`;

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
      contractDate: true,
      status: true,
      listPriceEur: true,
      companyDiscountEur: true,
      agentCommissionDiscountEur: true,
      salePriceEur: true,
      basePriceEur: true,
      commissionAmountEur: true,
      project: { select: { id: true, name: true } },
      apartment: { select: { type: true, unitNo: true } },
      customer: { select: { name: true } },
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

  return sales.map((s) => ({
    id: s.id,
    contractDate: s.contractDate,
    status: s.status,
    listPriceEur: Number(s.listPriceEur),
    companyDiscountEur: Number(s.companyDiscountEur),
    agentCommissionDiscountEur: Number(s.agentCommissionDiscountEur),
    salePriceEur: Number(s.salePriceEur),
    basePriceEur: Number(s.basePriceEur),
    projectId: s.project.id,
    projectName: s.project.name,
    apartmentType: s.apartment.type,
    unitNo: s.apartment.unitNo,
    customerName: s.customer.name,
    agentId: s.agent?.id ?? null,
    agentName: s.agent?.name ?? null,
    agentFirmName: s.agent?.firmName ?? null,
    salesRepId: s.salesRep?.id ?? null,
    salesRepName: s.salesRep?.name ?? null,
    commissionAmountEur: Number(s.commissionAmountEur),
    installments: s.installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      amountEur: Number(i.amountEur),
    })),
    collections: s.collections.map((c) => ({
      id: c.id,
      date: c.collectionDate,
      amountEur: Number(c.amountEur),
      paymentMethod: c.paymentMethod,
    })),
    totalCollected: s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0),
    totalCommissionPaid: s.commissionPayments.reduce(
      (sum, c) => sum + Number(c.amountEur),
      0
    ),
  }));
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
      ...(params.dateFrom ? { gte: new Date(params.dateFrom) } : {}),
      ...(params.dateTo ? { lte: new Date(params.dateTo) } : {}),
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
    if (!resolved) return { hata: `"${params.agentId}" adında bir emlakçı bulunamadı.` };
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
  const sales = await fetchSalesForReports(companyId, {
    customer: { name: { contains: params.customerName } },
  });
  if (sales.length === 0) {
    return { hata: `"${params.customerName}" adında bir müşteri bulunamadı.` };
  }
  return {
    sonuclar: sales.map((s) => {
      const remaining = s.salePriceEur - s.totalCollected;
      const statuses = computeInstallmentStatuses(s.installments, s.totalCollected);
      const overdue = s.installments
        .filter((i) => statuses[i.id] === "GECIKMIS")
        .reduce((sum, i) => sum + i.amountEur, 0);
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
      "Emlakçı komisyon özetini döner: satış adedi, toplam/ödenen/kalan komisyon. " +
      "Emlakçı belirtilmezse tüm emlakçılar için özet döner.",
    inputSchema: z.object({
      agentId: z
        .string()
        .optional()
        .describe("Emlakçının adı, firma adı veya ID'si (opsiyonel)"),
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

  return [
    get_sales_summary,
    get_installments_schedule,
    get_overdue_customers,
    get_collection_summary,
    get_customer_balance,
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
