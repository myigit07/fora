import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import type { SaleForReports } from "./aggregations";

/**
 * Shared loader for the per-report routes (satis / tahsilat-alacak /
 * acente-komisyon / gerceklesen-tahsilat / satis-ekibi). Each report page is
 * its own route now, so the (previously page-local) query lives here to avoid
 * duplicating it five times. Scopes to the current user's company + AKTIF sales.
 */
export async function getReportSales(): Promise<SaleForReports[]> {
  const user = await requireUserPage();

  const sales = await prisma.sale.findMany({
    where: { companyId: user.companyId, status: "AKTIF" },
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
      contractId: true,
      contract: {
        select: {
          contractNumber: true,
          // v2: buyer name(s) come from the contract's uniform buyer list.
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      project: { select: { id: true, name: true } },
      apartment: { select: { type: true, unitNo: true } },
      agent: { select: { id: true, name: true, firmName: true } },
      salesRep: { select: { id: true, name: true } },
      salesManager: { select: { id: true, name: true } },
      installments: { select: { id: true, dueDate: true, amountEur: true } },
      collections: {
        select: {
          id: true,
          collectionDate: true,
          amountEur: true,
          paymentMethod: true,
        },
        orderBy: { collectionDate: "desc" },
      },
      commissionPayments: { select: { amountEur: true } },
    },
    orderBy: { contractDate: "asc" },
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
    // v2: joined contract buyer names (falls back to the legacy Sale.customer for
    // null-contract sales). Grouping/counting logic is unchanged (Faz 4).
    customerName: saleBuyerDisplayName(s),
    contractId: s.contractId,
    contractNumber: s.contract?.contractNumber ?? null,
    agentId: s.agent?.id ?? null,
    agentName: s.agent?.name ?? null,
    agentFirmName: s.agent?.firmName ?? null,
    salesRepId: s.salesRep?.id ?? null,
    salesRepName: s.salesRep?.name ?? null,
    salesManagerId: s.salesManager?.id ?? null,
    salesManagerName: s.salesManager?.name ?? null,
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
