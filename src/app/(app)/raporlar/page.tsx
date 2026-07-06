import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { RaporlarClient } from "./raporlar-client";
import type { SaleForReports } from "./aggregations";

export const dynamic = "force-dynamic";

export default async function RaporlarPage() {
  const user = await requireUser();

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
      project: { select: { id: true, name: true } },
      apartment: { select: { type: true, unitNo: true } },
      customer: { select: { name: true } },
      agent: { select: { id: true, name: true, firmName: true } },
      salesRep: { select: { id: true, name: true } },
      installments: { select: { id: true, dueDate: true, amountEur: true } },
      collections: { select: { amountEur: true } },
      commissionPayments: { select: { amountEur: true } },
    },
    orderBy: { contractDate: "asc" },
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-xl font-semibold text-gradient-primary">
          Raporlar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Satış, tahsilat ve emlakçı komisyon performansına genel bakış.
        </p>
      </div>
      <RaporlarClient sales={salesForReports} />
    </div>
  );
}
