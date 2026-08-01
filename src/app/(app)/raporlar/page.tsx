import { BarChart3 } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { RaporlarClient } from "./raporlar-client";
import type { SaleForReports } from "./aggregations";

export const dynamic = "force-dynamic";

export default async function RaporlarPage() {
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
      project: { select: { id: true, name: true } },
      apartment: { select: { type: true, unitNo: true } },
      customer: { select: { name: true } },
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

  return (
    <div className="relative space-y-5">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={BarChart3}
          title="Raporlar"
          description="Satış, tahsilat ve emlakçı komisyon performansına genel bakış."
        />
      </FadeIn>
      <div className="relative z-10">
        <RaporlarClient sales={salesForReports} />
      </div>
    </div>
  );
}
