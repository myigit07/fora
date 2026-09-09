import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { DashboardClient } from "./dashboard-client";
import type { SaleForReports } from "./raporlar/aggregations";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUserPage();

  const [sales, projects] = await Promise.all([
    prisma.sale.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        contractId: true,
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
        // v2: buyer name(s) from the contract's uniform buyer list.
        contract: {
          select: {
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
    }),
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const salesForReports: SaleForReports[] = sales.map((s) => ({
    id: s.id,
    contractId: s.contractId,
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
    customerName: saleBuyerDisplayName(s),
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

  return <DashboardClient sales={salesForReports} projects={projects} />;
}
