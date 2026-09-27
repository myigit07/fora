import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import {
  CURRENT_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";

// One AKTIF sale made through an agent, with its running commission totals
// (paid = sum of that sale's CommissionPayment rows). Shared by the agent
// drill-down report (raporlar/emlakcilar/[agentId]) and the Acente Kartı
// "Satışlar ve Komisyonlar" section so the query lives in exactly one place.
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
  salePriceEur: number;
  commissionAmountEur: number;
  commissionPaidEur: number;
  commissionRemainingEur: number;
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
  const sales = await prisma.sale.findMany({
    where: { agentId, companyId, status: "AKTIF", salesChannel: "ACENTE_ILE" },
    select: {
      id: true,
      contractId: true,
      contractDate: true,
      salePriceEur: true,
      commissionAmountEur: true,
      project: { select: { name: true } },
      apartment: { select: { unitNo: true, type: true } },
      // v2: buyer name(s) from the contract's uniform buyer list.
      contract: {
        select: {
          currentSalesReps: CURRENT_SALES_REPS_SELECT,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      commissionPayments: { select: { amountEur: true } },
    },
    orderBy: { contractDate: "desc" },
  });

  return sales.map((s) => {
    const commissionAmountEur = Number(s.commissionAmountEur);
    const commissionPaidEur = s.commissionPayments.reduce(
      (sum, p) => sum + Number(p.amountEur),
      0
    );
    return {
      id: s.id,
      contractId: s.contractId,
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
      apartmentType: s.apartment.type,
      customerName: saleBuyerDisplayName(s),
      contractDate: s.contractDate,
      currentSalesRepNames: formatSalesRepNames(toSalesRepPeople(s.contract?.currentSalesReps)),
      salePriceEur: Number(s.salePriceEur),
      commissionAmountEur,
      commissionPaidEur,
      commissionRemainingEur: commissionAmountEur - commissionPaidEur,
    };
  });
}
