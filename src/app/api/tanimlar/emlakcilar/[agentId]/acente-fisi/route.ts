import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { calcCommissionRate } from "@/lib/contract/pricing";
import { loadSalesForReports } from "@/lib/reports/sales-for-reports";
import { loadAgentCommissionPayments } from "@/lib/agent-commissions";
import {
  describeCommissionPaymentFilters,
  filterCommissionPayments,
  parseCommissionPaymentFilters,
} from "@/lib/commission-payment-list";
import { saleOverdueAmount, saleOverdueContract } from "@/app/(app)/raporlar/aggregations";
import {
  AcenteFisiDocument,
  type AcenteFisiSale,
  type LogoImage,
} from "@/lib/pdf/acente-fisi-document";

async function loadLogo(logoUrl: string | null): Promise<LogoImage> {
  const dataUriMatch = logoUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (dataUriMatch) {
    const format = dataUriMatch[1] === "png" ? "png" : "jpg";
    return { data: Buffer.from(dataUriMatch[2], "base64"), format };
  }
  try {
    const data = await readFile(path.join(process.cwd(), "public", "fora-logo.png"));
    return { data, format: "png" };
  } catch {
    return null;
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  // Commission data must never reach SATIS — same posture as everywhere else.
  // GEÇİCİ (2026-09-11): SATIS de indirebilir (komisyon görünürlüğü dahil) — FINANS/
  // YONETICI ile eşit (kullanıcı kararı). KALICI hâlde son `&& user.role !== "SATIS"`
  // kaldırılmalı (SATIS tekrar 403 alır). bkz. CLAUDE.md "Roles".
  if (user.role !== "FINANS" && user.role !== "YONETICI" && user.role !== "SATIS") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { agentId } = await params;
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    include: { company: true },
  });
  if (!agent || agent.companyId !== user.companyId) {
    return new NextResponse("Not found", { status: 404 });
  }

  // AKTIF, ACENTE_ILE-channel sales through this agent, oldest → newest (per the
  // fiche spec). Channel filter matches the Satış Kartı commission gate + the
  // shared getAgentSalesWithCommission helper, so commission visibility stays
  // consistent everywhere (legacy null/direct-channel rows are excluded).
  // Çoklu para birimi (commit 7): TEK rapor yükleyicisi — Raporlar/Genel Bakış/
  // Acente Kartı ile aynı EUR çevirisi ve ORTAK dağıtımı. Fiş birden fazla
  // sözleşmeyi topladığı için tutarlar EUR: fiyat/komisyon/kalan/vadesi geçmiş
  // sözleşme kuruyla, tahsil edilen ve ödenen komisyon gerçek EUR.
  const sales = await loadSalesForReports(user.companyId, {
    agentId: agent.id,
    status: "AKTIF",
    salesChannel: "ACENTE_ILE",
  });

  const fisiSales: AcenteFisiSale[] = sales.map((s) => ({
    projectName: s.projectName,
    unitNo: s.unitNo,
    contractDate: s.contractDate,
    customerName: s.customerName,
    apartmentType: s.apartmentType,
    salePriceEur: s.salePriceEur,
    collectedEur: s.collectedEur,
    overdueEur: saleOverdueAmount(s),
    overdue: saleOverdueContract(s),
    remainingCollectionEur: Math.max(0, s.remainingEur),
    commissionAmountEur: s.commissionAmountEur,
    // Oran saklanmaz — girilen komisyon / satış fiyatından türetilir (bilgi amaçlı).
    commissionRate: calcCommissionRate(s.commissionAmountEur, s.salePriceEur),
    commissionPaidEur: s.commissionPaidEur,
    commissionRemainingEur: s.commissionRemainingEur,
    // Satırlar sözleşme biriminde (+ EUR); TOPLAM EUR.
    currency: s.currency,
    salePrice: s.salePrice,
    collected: s.collectedContract,
    remainingCollection: Math.max(0, s.remaining),
    commissionAmount: s.commissionAmount,
    commissionPaid: s.commissionPaid,
    commissionRemaining: s.commissionRemaining,
  }));

  // "Komisyon Ödemeleri": Acente Kartı'ndaki tabloyla AYNI kapsam ve AYNI filtre
  // fonksiyonu — PDF ekranda görüleni basar; filtre varsa küçük not eklenir.
  const searchParams = new URL(req.url).searchParams;
  const paymentFilters = parseCommissionPaymentFilters((k) => searchParams.get(k));
  const allPayments = await loadAgentCommissionPayments(agent.id, user.companyId);
  const payments = filterCommissionPayments(allPayments, paymentFilters);
  const paymentFilterNote = describeCommissionPaymentFilters(paymentFilters, allPayments);

  const logo = await loadLogo(agent.company.logoUrl);

  await ensurePdfFontsReady();
  const buffer = await renderToBuffer(
    AcenteFisiDocument({
      data: {
        company: { name: agent.company.name, logo },
        agent: {
          firmName: agent.firmName,
          name: agent.name,
          taxNo: agent.taxNo,
          phone: agent.phone,
          email: agent.email,
          legalAddress: agent.legalAddress,
        },
        // No single "company signing authority" field exists company-wide, so the
        // firma box auto-fills the company's Unvan; the acente box uses the
        // agent's Sahibi (agent.name).
        firmaSignatureName: agent.company.name,
        acenteSignatureName: agent.name,
        sales: fisiSales,
        payments: payments.map((p) => ({
          paymentDate: p.paymentDate,
          projectName: p.projectName,
          unitNo: p.unitNo,
          customerName: p.customerName,
          originalAmount: p.originalAmount,
          originalCurrency: p.originalCurrency,
          amountEur: p.amountEur,
          paymentMethod: p.paymentMethod,
          cancelled: p.cancelled,
        })),
        paymentFilterNote,
        generatedAt: new Date(),
      },
    })
  );

  const safeName = (agent.firmName || agent.name).replace(/[^\p{L}\p{N}_-]+/gu, "-");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`acente-fisi-${safeName}.pdf`),
    },
  });
}
