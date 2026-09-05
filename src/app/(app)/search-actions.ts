"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guards";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";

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
        // Match ANY contract buyer's name (ContractCustomer, v2's uniform list).
        { contract: { customers: { some: { customer: { name: { contains: trimmed } } } } } },
        { apartment: { unitNo: { contains: trimmed } } },
      ],
    },
    select: {
      id: true,
      // v2: buyer name(s) from the contract's uniform buyer list.
      contract: {
        select: {
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      apartment: { select: { unitNo: true } },
      project: { select: { name: true } },
    },
    orderBy: { contractDate: "desc" },
    take: SEARCH_RESULT_LIMIT,
  });

  return sales.map((s) => ({
    id: s.id,
    customerName: saleBuyerDisplayName(s),
    unitNo: s.apartment.unitNo,
    projectName: s.project.name,
  }));
}
