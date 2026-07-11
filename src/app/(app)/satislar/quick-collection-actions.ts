"use server";

import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";

export type QuickCollectionSaleOption = {
  saleId: string;
  projectId: string;
  projectName: string;
  unitNo: string;
  customerName: string;
};

export async function getActiveSalesForQuickCollection(): Promise<
  QuickCollectionSaleOption[]
> {
  const user = await requireFinans();

  const sales = await prisma.sale.findMany({
    where: { companyId: user.companyId, status: "AKTIF" },
    select: {
      id: true,
      project: { select: { id: true, name: true } },
      apartment: { select: { unitNo: true } },
      customer: { select: { name: true } },
    },
    orderBy: [{ project: { name: "asc" } }, { apartment: { unitNo: "asc" } }],
  });

  return sales.map((s) => ({
    saleId: s.id,
    projectId: s.project.id,
    projectName: s.project.name,
    unitNo: s.apartment.unitNo,
    customerName: s.customer.name,
  }));
}
