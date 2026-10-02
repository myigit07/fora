import { prisma } from "@/lib/prisma";
import { loadSalesForReports } from "@/lib/reports/sales-for-reports";
import { SALE_BUYERS_SELECT, saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { isContractCancelled } from "@/lib/contract/cancellation";
import type { CommissionPaymentListRow } from "@/lib/commission-payment-list";

// One AKTIF sale made through an agent, with its running commission totals.
// Shared by the agent drill-down report (raporlar/emlakcilar/[agentId]) and the
// Acente Kartı "Satışlar ve Komisyonlar" section. Çoklu para birimi (commit 7):
// veriler TEK rapor yükleyicisinden (loadSalesForReports) EUR olarak gelir —
// fiyat/komisyon sözleşme kuruyla, ödenen komisyon gerçek EUR (ödeme günü kuru).
// Kuruş düzeyinde: komisyon = ödenen − kur farkı + kalan.
export type AgentSaleCommission = {
  id: string;
  // Parent Sözleşme → links open the Sözleşme Kartı. Non-null in practice (an
  // AKTIF ACENTE_ILE sale is always contract-wrapped), nullable for safety.
  contractId: string | null;
  projectName: string;
  unitNo: string;
  apartmentType: string;
  customerName: string;
  contractDate: Date;
  currentSalesRepNames: string | null;
  /** Sözleşme para birimi + birimdeki satış fiyatı (EUR dışı parantez için). */
  currency: string;
  salePrice: number;
  salePriceEur: number;
  commissionAmountEur: number;
  commissionPaidEur: number;
  commissionRemainingEur: number;
  commissionFxDiffEur: number;
  /** Komisyon / ödenen / kalan — SÖZLEŞME para biriminde (satır gösterimi). */
  commissionAmount: number;
  commissionPaid: number;
  commissionRemaining: number;
};

// Scope: AKTIF sales made through the ACENTE_ILE channel only. This mirrors the
// Satış Kartı commission gate (salesChannel === "ACENTE_ILE") exactly, so a sale
// never shows commission in one place while hiding it in another — legacy rows
// with a stray agentId but a null/direct channel are excluded here too.
// Cancelled (IPTAL) sales are excluded (commission only matters for active
// sales). Company is re-checked as defence in depth even though callers verify
// agent ownership first.
export async function getAgentSalesWithCommission(
  agentId: string,
  companyId: string
): Promise<AgentSaleCommission[]> {
  const sales = await loadSalesForReports(companyId, {
    agentId,
    status: "AKTIF",
    salesChannel: "ACENTE_ILE",
  });

  // Yükleyici sözleşme tarihine göre artan sıralar; kart en yeniden başlar.
  return [...sales].reverse().map((s) => ({
    id: s.id,
    contractId: s.contractId,
    projectName: s.projectName,
    unitNo: s.unitNo,
    apartmentType: s.apartmentType,
    customerName: s.customerName,
    contractDate: s.contractDate,
    currentSalesRepNames: s.currentSalesRepNames,
    currency: s.currency,
    salePrice: s.salePrice,
    salePriceEur: s.salePriceEur,
    commissionAmountEur: s.commissionAmountEur,
    commissionPaidEur: s.commissionPaidEur,
    commissionRemainingEur: s.commissionRemainingEur,
    commissionFxDiffEur: s.commissionFxDiffEur,
    commissionAmount: s.commissionAmount,
    commissionPaid: s.commissionPaid,
    commissionRemaining: s.commissionRemaining,
  }));
}

// Acente Kartı + Acente Fişi "Komisyon Ödemeleri" tablosu: bu acenteye yapılan
// TÜM komisyon ödemeleri (ödeme kaydının acentesi = bu acente), iptal edilmiş
// sözleşmelerinkiler DAHİL (`cancelled` etiketi — para gerçekten ödenmiştir).
// Yine de komisyon kapısı korunur: yalnız "Acente İle Satış" kanalındaki
// satışların ödemeleri. Firma izolasyonu satış üzerinden yeniden doğrulanır.
// En yeni ödeme en üstte. Filtre: `filterCommissionPayments` (saf, ortak).
export async function loadAgentCommissionPayments(
  agentId: string,
  companyId: string
): Promise<CommissionPaymentListRow[]> {
  const payments = await prisma.commissionPayment.findMany({
    where: { agentId, sale: { companyId, salesChannel: "ACENTE_ILE" } },
    orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      paymentDate: true,
      originalAmount: true,
      originalCurrency: true,
      amountEur: true,
      contractAmount: true,
      exchangeRateType: true,
      exchangeRate: true,
      paymentMethod: true,
      notes: true,
      sale: {
        select: {
          id: true,
          status: true,
          contractId: true,
          project: { select: { id: true, name: true } },
          apartment: { select: { id: true, unitNo: true } },
          contract: {
            select: {
              contractNumber: true,
              currency: true,
              cancelledAt: true,
              customers: SALE_BUYERS_SELECT.contract.select.customers,
            },
          },
        },
      },
    },
  });

  return payments.map((p) => ({
    id: p.id,
    saleId: p.sale.id,
    contractId: p.sale.contractId,
    contractNumber: p.sale.contract?.contractNumber ?? null,
    paymentDate: p.paymentDate,
    projectId: p.sale.project.id,
    projectName: p.sale.project.name,
    apartmentId: p.sale.apartment.id,
    unitNo: p.sale.apartment.unitNo,
    customerName: saleBuyerDisplayName(p.sale),
    originalAmount: Number(p.originalAmount),
    originalCurrency: p.originalCurrency,
    amountEur: Number(p.amountEur),
    contractAmount: Number(p.contractAmount),
    contractCurrency: p.sale.contract?.currency ?? "EUR",
    exchangeRateType: p.exchangeRateType,
    exchangeRate: p.exchangeRate === null ? null : Number(p.exchangeRate),
    paymentMethod: p.paymentMethod,
    notes: p.notes,
    cancelled: isContractCancelled(p.sale.contract) || p.sale.status === "IPTAL",
  }));
}
