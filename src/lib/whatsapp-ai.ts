import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { formatEUR } from "@/lib/format";
import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  computeOverdueCustomers,
  type SaleForReports,
} from "@/app/(app)/raporlar/aggregations";

const anthropic = new Anthropic();

const SYSTEM_PROMPT = `Sen FORA emlak finans portalının asistanısın.
Sadece yetkili kullanıcıların sorularını yanıtla.
Veritabanından bilgi çek ve Türkçe cevap ver.`;

/**
 * WHATSAPP_AUTHORIZED_NUMBERS gates access by phone number only — there is no
 * phone-to-company mapping in the schema. This assistant therefore answers
 * against a single company (the first one found), matching how each FORA
 * deployment in practice serves one construction company's WhatsApp number.
 */
async function loadCompanyContext() {
  const company = await prisma.company.findFirst({
    orderBy: { createdAt: "asc" },
  });
  if (!company) return null;

  const sales = await prisma.sale.findMany({
    where: { companyId: company.id },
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
      collections: { select: { amountEur: true } },
      commissionPayments: { select: { amountEur: true } },
    },
  });

  const salesForReports: SaleForReports[] = sales.map((s) => ({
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
    totalCollected: s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0),
    totalCommissionPaid: s.commissionPayments.reduce(
      (sum, c) => sum + Number(c.amountEur),
      0
    ),
  }));

  return { company, sales: salesForReports };
}

function buildDataSummary(
  company: { name: string },
  sales: SaleForReports[]
) {
  const activeSales = sales.filter((s) => s.status === "AKTIF");
  const totals = computeDashboardTotals(activeSales);
  const perProject = computePerProjectDashboardSummary(activeSales);
  const overdueCustomers = computeOverdueCustomers(activeSales).slice(0, 10);

  const lines: string[] = [];
  lines.push(`ŞİRKET: ${company.name}`);
  lines.push(`Toplam Satış Sayısı: ${totals.totalSalesCount}`);
  lines.push(`Toplam Ciro: ${formatEUR(totals.totalRevenueEur)}`);
  lines.push(`Toplam Tahsilat: ${formatEUR(totals.totalCollectedEur)}`);
  lines.push(`Kalan Alacak: ${formatEUR(totals.totalRemainingEur)}`);
  lines.push(`Vadesi Geçmiş Tutar: ${formatEUR(totals.totalOverdueEur)}`);
  lines.push(`Tahsilat Oranı: %${totals.collectedPercent}`);

  if (perProject.length > 0) {
    lines.push("");
    lines.push("PROJE BAZINDA ÖZET:");
    for (const p of perProject) {
      lines.push(
        `- ${p.projectName}: ${p.salesCount} satış, ${formatEUR(p.totalRevenueEur)} ciro, ` +
          `${formatEUR(p.collectedEur)} tahsil edildi (%${p.collectedPercent}), ` +
          `kalan ${formatEUR(p.remainingEur)}`
      );
    }
  }

  if (overdueCustomers.length > 0) {
    lines.push("");
    lines.push("VADESİ GEÇEN ÖDEMESİ OLAN MÜŞTERİLER (en yüksek 10):");
    for (const c of overdueCustomers) {
      lines.push(
        `- ${c.customerName} (${c.projectName}, Daire ${c.unitNo}): ${formatEUR(c.overdueAmountEur)}`
      );
    }
  }

  return lines.join("\n");
}

export async function answerWhatsAppQuestion(question: string): Promise<string> {
  try {
    const context = await loadCompanyContext();
    if (!context) {
      return "Şu anda kayıtlı bir şirket bulunamadı.";
    }

    const dataSummary = buildDataSummary(context.company, context.sales);

    const response = await anthropic.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 1024,
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content:
            `Aşağıda şirketin güncel finansal veri özeti yer alıyor. Bu verilere ` +
            `dayanarak kullanıcının sorusunu yanıtla. Bu bir WhatsApp mesajı olduğu ` +
            `için markdown biçimlendirme kullanma, düz metin ve kısa paragraflar kullan.\n\n` +
            `--- VERİ ÖZETİ ---\n${dataSummary}\n--- VERİ ÖZETİ SONU ---\n\n` +
            `Kullanıcının sorusu: ${question}`,
        },
      ],
    });

    const textBlock = response.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );
    return textBlock?.text.trim() || "Bir cevap oluşturulamadı, lütfen tekrar deneyin.";
  } catch (e) {
    return e instanceof Error
      ? `Bir hata oluştu: ${e.message}`
      : "Beklenmeyen bir hata oluştu.";
  }
}
