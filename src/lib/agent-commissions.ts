import { loadSalesForReports } from "@/lib/reports/sales-for-reports";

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
