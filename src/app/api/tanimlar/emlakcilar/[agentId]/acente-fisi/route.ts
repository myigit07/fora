import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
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
import { AcenteFisiDocument, type AcenteFisiSale } from "@/lib/pdf/acente-fisi-document";
import { loadCompanyLogo } from "@/lib/pdf/company-logo";
import { withPdfRenderSlot } from "@/lib/pdf/render-slot";
import { auditDataAccess } from "@/lib/audit-access";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const auth = await checkPermissionRoute("agent.fisi");
  if ("response" in auth) return auth.response;
  const { user } = auth;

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

  const logo = await loadCompanyLogo(agent.company.logoUrl);

  await ensurePdfFontsReady();
  const buffer = await withPdfRenderSlot(() => renderToBuffer(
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
  ));
  if (buffer instanceof NextResponse) return buffer;

  await auditDataAccess(user, {
    action: "EXPORT",
    entityType: "AGENT",
    kind: "acente-fisi",
    format: "pdf",
    entityId: agent.id,
    entityName: agent.firmName || agent.name,
    rowCount: fisiSales.length,
    scope: { paymentRows: payments.length, paymentFilter: payments.length !== allPayments.length },
  });

  const safeName = (agent.firmName || agent.name).replace(/[^\p{L}\p{N}_-]+/gu, "-");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`acente-fisi-${safeName}.pdf`),
    },
  });
}
