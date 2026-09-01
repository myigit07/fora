import { prisma } from "@/lib/prisma";
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";

export type SalesFilterParams = {
  projectId?: string;
  agentId?: string;
  type?: string;
  from?: string;
  to?: string;
  customer?: string;
  unitNo?: string;
  showCancelled?: string;
  percentRange?: string;
};

export function buildSalesWhere(companyId: string, params: SalesFilterParams) {
  const showCancelled = params.showCancelled === "1";

  return {
    companyId,
    status: showCancelled ? ("IPTAL" as const) : ("AKTIF" as const),
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.agentId ? { agentId: params.agentId } : {}),
    ...(params.type || params.unitNo
      ? {
          apartment: {
            ...(params.type ? { type: params.type } : {}),
            ...(params.unitNo ? { unitNo: { contains: params.unitNo } } : {}),
          },
        }
      : {}),
    ...(params.customer
      ? { customer: { name: { contains: params.customer } } }
      : {}),
    ...(params.from || params.to
      ? {
          contractDate: {
            // from/to are start/end-of-local-day ISO instants sent by the
            // client (see date-range.ts). `lte` uses END-of-day so a same-day
            // range [X, X] includes a sale whose contractDate is that day.
            ...(params.from ? { gte: parseRangeStart(params.from) } : {}),
            ...(params.to ? { lte: parseRangeEnd(params.to) } : {}),
          },
        }
      : {}),
  };
}

export type FilteredSaleRow = {
  id: string;
  // Sözleşme (Contract) linkage — null for every sale until F2 starts creating
  // contracts. The Satış Sözleşmeleri list groups rows by this; a null value is
  // rendered as its own implicit single-line contract.
  contractId: string | null;
  projectName: string;
  customerId: string;
  customerName: string;
  apartmentId: string;
  unitNo: string;
  type: string;
  floor: number;
  contractDate: Date;
  listPriceEur: number;
  salePriceEur: number;
  collectedEur: number;
  collectedPercent: number;
  salesManagerName: string | null;
  agentName: string | null;
  status: "AKTIF" | "IPTAL";
};

// Fetches every sale matching the filters (no pagination) so percent-based
// filtering and full exports can operate on the complete result set — the
// collected percentage is derived from collections, not a stored/indexable
// column, so it can't be expressed as a Prisma `where` clause.
export async function fetchFilteredSales(
  companyId: string,
  params: SalesFilterParams
): Promise<FilteredSaleRow[]> {
  const where = buildSalesWhere(companyId, params);

  const sales = await prisma.sale.findMany({
    where,
    select: {
      id: true,
      contractId: true,
      contractDate: true,
      listPriceEur: true,
      salePriceEur: true,
      status: true,
      project: { select: { name: true } },
      apartment: { select: { id: true, unitNo: true, type: true, floor: true } },
      customer: { select: { id: true, name: true } },
      salesManager: { select: { name: true } },
      agent: { select: { name: true } },
      collections: { select: { amountEur: true } },
    },
    orderBy: { contractDate: "desc" },
  });

  const rows: FilteredSaleRow[] = sales.map((s) => {
    const salePriceEur = Number(s.salePriceEur);
    const collectedEur = s.collections.reduce(
      (sum, c) => sum + Number(c.amountEur),
      0
    );
    const collectedPercent =
      salePriceEur > 0 ? Math.round((collectedEur / salePriceEur) * 100) : 0;

    return {
      id: s.id,
      contractId: s.contractId,
      projectName: s.project.name,
      customerId: s.customer.id,
      customerName: s.customer.name,
      apartmentId: s.apartment.id,
      unitNo: s.apartment.unitNo,
      type: s.apartment.type,
      floor: s.apartment.floor,
      contractDate: s.contractDate,
      listPriceEur: Number(s.listPriceEur),
      salePriceEur,
      collectedEur,
      collectedPercent,
      salesManagerName: s.salesManager?.name ?? null,
      agentName: s.agent?.name ?? null,
      status: s.status,
    };
  });

  if (!params.percentRange) return rows;

  const bucket = PERCENT_RANGE_OPTIONS.find(
    (o) => o.value === params.percentRange
  );
  if (!bucket) return rows;

  return rows.filter(
    (r) => r.collectedPercent >= bucket.min && r.collectedPercent <= bucket.max
  );
}
