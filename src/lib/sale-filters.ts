import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { ortakShares } from "@/lib/contract/ortak-report-distribution";
import { EUR, contractEurShares, toEur } from "@/lib/money";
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
  // Sözleşme Tutarı (contract total) — EUR KARŞILIĞI üzerinden (Karar 5; EUR dışı
  // sözleşmeler sözleşme kuruyla EUR'ya çevrilir, ham tutarlar karşılaştırılmaz).
  minTutar?: string; // alt sınır (EUR)
  maxTutar?: string; // üst sınır (EUR)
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
  // Çoklu para birimi: yukarıdaki fiyat alanları SÖZLEŞME biriminde (adlarındaki
  // "Eur" eski). currency + eurRate + salePriceInEur (daire payı, kuruş-tam) liste
  // parantezi, Excel EUR sütunları ve Sözleşme Tutarı filtresi için.
  currency: string;
  eurRate: number;
  salePriceInEur: number;
  salesChannel: "FIRMA_DIREKT" | "FIRMA_TEMSILCISI_DIREKT" | "ACENTE_ILE" | null;
  // Tahsil edilen — borçtan düşen tutar, SÖZLEŞME para biriminde (Collection.
  // contractAmount). ORTAK sözleşmede sözleşme düzeyi tahsilatın bu dairenin payı.
  collected: number;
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
      listPriceGross: true,
      listPriceNet: true,
      salePrice: true,
      commissionAmount: true,
      salesChannel: true,
      status: true,
      project: { select: { name: true } },
      apartment: { select: { id: true, unitNo: true, type: true, floor: true, areaM2: true } },
      // v2: buyer(s) + link targets from the contract's uniform buyer list.
      contract: {
        select: {
          // ORTAK: tahsilat sözleşme düzeyinde durur → aşağıda dairelere dağıtılır.
          paymentEntryMode: true,
          currency: true,
          eurRate: true,
          // EUR payı ağırlığı: iptaller dahil sözleşmenin TÜM daireleri.
          sales: { select: { id: true, salePrice: true } },
          currentSalesReps: CURRENT_SALES_REPS_SELECT,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customerId: true, customer: { select: { name: true } } },
          },
        },
      },
      agent: { select: { name: true } },
      collections: { select: { contractAmount: true } },
    },
    orderBy: { contractDate: "desc" },
  });

  // ORTAK sözleşmeler: tahsilat Contract'a bağlıdır (daire satırında boş) — önceden
  // bu yüzden %0 görünüyordu. Sözleşme düzeyi toplam, sözleşmenin TÜM daireleri
  // ağırlık alınarak (filtreden bağımsız) satış fiyatı oranında dağıtılır.
  const ortakContractIds = [
    ...new Set(
      sales
        .filter((s) => s.contract?.paymentEntryMode === "ORTAK" && s.contractId)
        .map((s) => s.contractId as string)
    ),
  ];
  const ortakShareBySale = new Map<string, number>();
  if (ortakContractIds.length > 0) {
    const ortakContracts = await prisma.contract.findMany({
      where: { id: { in: ortakContractIds }, companyId },
      select: {
        sales: { select: { id: true, salePrice: true } },
        collections: { select: { contractAmount: true } },
      },
    });
    for (const c of ortakContracts) {
      const total = c.collections.reduce((sum, col) => sum + Number(col.contractAmount), 0);
      const shares = ortakShares(
        c.sales.map((x) => ({ id: x.id, price: Number(x.salePrice) })),
        total
      );
      for (const [saleId, amount] of shares) ortakShareBySale.set(saleId, amount);
    }
  }

  // Satış fiyatı EUR payları (sözleşme kuruyla, kuruş-tam) — sözleşme başına bir kez.
  const eurShareBySale = new Map<string, number>();
  for (const s of sales) {
    if (eurShareBySale.has(s.id)) continue;
    const rate = s.contract ? Number(s.contract.eurRate) : 1;
    if (!s.contract) {
      eurShareBySale.set(s.id, toEur(Number(s.salePrice), rate));
      continue;
    }
    for (const x of contractEurShares(
      s.contract.sales.map((y) => ({ id: y.id, price: Number(y.salePrice) })),
      rate
    )) {
      eurShareBySale.set(x.id, x.amountEur);
    }
  }

  const rows: FilteredSaleRow[] = sales.map((s) => {
    const salePriceEur = Number(s.salePrice);
    const collected =
      s.contract?.paymentEntryMode === "ORTAK"
        ? ortakShareBySale.get(s.id) ?? 0
        : s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);
    const collectedPercent =
      salePriceEur > 0 ? Math.round((collected / salePriceEur) * 100) : 0;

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
      listPriceGrossEur: Number(s.listPriceGross),
      listPriceNetEur: Number(s.listPriceNet),
      salePriceEur,
      commissionAmountEur: Number(s.commissionAmount),
      currency: s.contract?.currency ?? EUR,
      eurRate: s.contract ? Number(s.contract.eurRate) : 1,
      salePriceInEur: eurShareBySale.get(s.id)!,
      salesChannel: s.salesChannel,
      collected,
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
      totals.set(keyOf(r), (totals.get(keyOf(r)) ?? 0) + r.salePriceInEur);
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
