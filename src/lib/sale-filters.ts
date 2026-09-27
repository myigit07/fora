import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import {
  CURRENT_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";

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
  // Sözleşme (Contract) filters.
  sozlesmeNo?: string; // free-text on Contract.contractNumber
  salesRep?: string; // User id — Güncel Satış Temsilcisi (Contract.currentSalesReps)
  minTutar?: string; // Sözleşme Tutarı (contract total) alt sınır
  maxTutar?: string; // Sözleşme Tutarı üst sınır
};

// Build the timezone-correct date range object shared by the two date branches.
function dateRange(params: SalesFilterParams) {
  return {
    // `lte` uses END-of-day so a same-day range [X, X] is inclusive (see date-range.ts).
    ...(params.from ? { gte: parseRangeStart(params.from) } : {}),
    ...(params.to ? { lte: parseRangeEnd(params.to) } : {}),
  };
}

export function buildSalesWhere(
  companyId: string,
  params: SalesFilterParams,
): Prisma.SaleWhereInput {
  const showCancelled = params.showCancelled === "1";
  const hasDate = Boolean(params.from || params.to);

  return {
    companyId,
    status: showCancelled ? ("IPTAL" as const) : ("AKTIF" as const),
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.agentId ? { agentId: params.agentId } : {}),
    // Sözleşme No + Güncel Satış Temsilcisi — relation filters on the parent
    // Contract (merged into ONE `contract` key). Required relation filters, so
    // null-contract sales never match. The rep filter keeps a sale if the chosen
    // person is ANY of the contract's current reps; each sale still appears once.
    ...(params.sozlesmeNo || params.salesRep
      ? {
          contract: {
            ...(params.sozlesmeNo
              ? { contractNumber: { contains: params.sozlesmeNo, mode: "insensitive" as const } }
              : {}),
            ...(params.salesRep
              ? { currentSalesReps: { some: { userId: params.salesRep } } }
              : {}),
          },
        }
      : {}),
    ...(params.type || params.unitNo
      ? {
          apartment: {
            ...(params.type ? { type: params.type } : {}),
            ...(params.unitNo ? { unitNo: { contains: params.unitNo, mode: "insensitive" } } : {}),
          },
        }
      : {}),
    // Müşteri Adı — v2: match ANY contract buyer's name (ContractCustomer). Wrapped
    // in AND so it never clobbers the date OR below (both are separate top-level
    // keys → ANDed).
    ...(params.customer
      ? {
          AND: [
            {
              contract: { customers: { some: { customer: { name: { contains: params.customer, mode: "insensitive" } } } } },
            },
          ],
        }
      : {}),
    // Sözleşme Tarihi — the SAME filter as the legacy Başlangıç/Bitiş one, now
    // contract-aware: for a contracted sale it reads Contract.contractDate
    // (authoritative), otherwise the sale's own contractDate.
    ...(hasDate
      ? {
          OR: [
            { contract: { contractDate: dateRange(params) } },
            { contractId: null, contractDate: dateRange(params) },
          ],
        }
      : {}),
  };
}

export type FilteredSaleRow = {
  id: string;
  // Sözleşme (Contract) linkage — null for every sale until F2 starts creating
  // contracts. The Satış Sözleşmeleri list groups rows by this.
  contractId: string | null;
  projectName: string;
  // Every buyer of this sale (contract's uniform list) — id + name, so the list can
  // render each as its own link. customerName is the joined display string (export).
  buyers: { id: string; name: string }[];
  customerName: string;
  apartmentId: string;
  unitNo: string;
  type: string;
  floor: number;
  areaM2: number;
  contractDate: Date;
  // Fiyat KAYNAK alanları (türetilenler pricing.ts'ten — örn. Excel dışa aktarma).
  listPriceGrossEur: number;
  listPriceNetEur: number;
  salePriceEur: number;
  commissionAmountEur: number;
  salesChannel: "FIRMA_DIREKT" | "FIRMA_TEMSILCISI_DIREKT" | "ACENTE_ILE" | null;
  collectedEur: number;
  collectedPercent: number;
  // Güncel Satış Temsilcisi(leri), "Ahmet, Mehmet" — null if none.
  currentSalesRepNames: string | null;
  agentName: string | null;
  status: "AKTIF" | "IPTAL";
};

// Fetches every sale matching the filters (no pagination) so percent-based
// filtering and full exports can operate on the complete result set — the
// collected percentage and the contract total are derived from related rows,
// not stored/indexable columns, so they can't be expressed as a Prisma `where`.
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
      listPriceGrossEur: true,
      listPriceNetEur: true,
      salePriceEur: true,
      commissionAmountEur: true,
      salesChannel: true,
      status: true,
      project: { select: { name: true } },
      apartment: { select: { id: true, unitNo: true, type: true, floor: true, areaM2: true } },
      // v2: buyer(s) + link targets from the contract's uniform buyer list.
      contract: {
        select: {
          currentSalesReps: CURRENT_SALES_REPS_SELECT,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customerId: true, customer: { select: { name: true } } },
          },
        },
      },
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
      buyers: (s.contract?.customers ?? []).map((c) => ({
        id: c.customerId,
        name: c.customer.name,
      })),
      customerName: saleBuyerDisplayName(s),
      apartmentId: s.apartment.id,
      unitNo: s.apartment.unitNo,
      type: s.apartment.type,
      floor: s.apartment.floor,
      areaM2: Number(s.apartment.areaM2),
      contractDate: s.contractDate,
      listPriceGrossEur: Number(s.listPriceGrossEur),
      listPriceNetEur: Number(s.listPriceNetEur),
      salePriceEur,
      commissionAmountEur: Number(s.commissionAmountEur),
      salesChannel: s.salesChannel,
      collectedEur,
      collectedPercent,
      currentSalesRepNames: formatSalesRepNames(toSalesRepPeople(s.contract?.currentSalesReps)),
      agentName: s.agent?.name ?? null,
      status: s.status,
    };
  });

  let result = rows;

  // Tahsilat % — post-fetch (derived, not indexable).
  if (params.percentRange) {
    const bucket = PERCENT_RANGE_OPTIONS.find(
      (o) => o.value === params.percentRange
    );
    if (bucket) {
      result = result.filter(
        (r) => r.collectedPercent >= bucket.min && r.collectedPercent <= bucket.max
      );
    }
  }

  // Sözleşme Tutarı — the CONTRACT total (Σ of the contract's visible sales'
  // prices; for a null-contract sale, its own price). Computed over the filtered
  // set so it matches the total shown in the grouped cell, and drops all of a
  // contract's sales together. Post-fetch since it's an aggregate.
  const min = params.minTutar ? Number(params.minTutar) : null;
  const max = params.maxTutar ? Number(params.maxTutar) : null;
  if ((min !== null && !Number.isNaN(min)) || (max !== null && !Number.isNaN(max))) {
    const totals = new Map<string, number>();
    const keyOf = (r: FilteredSaleRow) => r.contractId ?? `s:${r.id}`;
    for (const r of result) {
      totals.set(keyOf(r), (totals.get(keyOf(r)) ?? 0) + r.salePriceEur);
    }
    result = result.filter((r) => {
      const t = totals.get(keyOf(r)) ?? 0;
      if (min !== null && !Number.isNaN(min) && t < min) return false;
      if (max !== null && !Number.isNaN(max) && t > max) return false;
      return true;
    });
  }

  return result;
}
