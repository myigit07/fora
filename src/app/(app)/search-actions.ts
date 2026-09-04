"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guards";

const SEARCH_RESULT_LIMIT = 8;

export type SaleSearchResult = {
  id: string;
  customerName: string;
  unitNo: string;
  projectName: string;
};

export async function searchSales(query: string): Promise<SaleSearchResult[]> {
  const user = await requireUser();
  const trimmed = query.trim();
  if (!trimmed) return [];

  const sales = await prisma.sale.findMany({
    where: {
      companyId: user.companyId,
      OR: [
        { customer: { name: { contains: trimmed } } },
        // Also match a contract CO-BUYER's name (ContractCustomer, v2), not just
        // the primary.
        { contract: { customers: { some: { customer: { name: { contains: trimmed } } } } } },
        { apartment: { unitNo: { contains: trimmed } } },
      ],
    },
    select: {
      id: true,
      customer: { select: { name: true } },
      apartment: { select: { unitNo: true } },
      project: { select: { name: true } },
    },
    orderBy: { contractDate: "desc" },
    take: SEARCH_RESULT_LIMIT,
  });

  return sales.map((s) => ({
    id: s.id,
    customerName: s.customer.name,
    unitNo: s.apartment.unitNo,
    projectName: s.project.name,
  }));
}
