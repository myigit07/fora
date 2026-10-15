import { prisma } from "@/lib/prisma";
import {
  fetchFilteredSales,
  type FilteredSaleRow,
  type SalesFilterParams,
} from "@/lib/sale-filters";
import type { SaleLine, SaleGroup } from "./satislar-client";

// Satış Sözleşmeleri listesinin tek veri yolu — hem sayfanın ilk (filtresiz)
// yüklemesi hem de filtre/sayfalama sunucu aksiyonu (list-actions.ts) bunu kullanır.
// Filtre mantığı fetchFilteredSales'te; Excel dışa aktarma da aynı fonksiyonu
// kullandığından ekrandaki liste ile Excel aynı kayıtları verir.

export const PAGE_SIZE = 25;

// Serialize a filtered sale into the client-facing line shape (Dates/Decimals
// become strings so the Server → Client prop is plain-serializable).
function toLine(s: FilteredSaleRow): SaleLine {
  return {
    id: s.id,
    projectName: s.projectName,
    buyers: s.buyers,
    customerName: s.customerName,
    apartmentId: s.apartmentId,
    unitNo: s.unitNo,
    type: s.type,
    floor: s.floor,
    m2: s.areaM2.toString(),
    contractDate: s.contractDate.toISOString(),
    salePriceEur: s.salePriceEur.toString(),
    currency: s.currency,
    eurRate: s.eurRate,
    salePriceInEur: s.salePriceInEur,
    collected: s.collected,
    currentSalesRepNames: s.currentSalesRepNames,
    agentName: s.agentName,
    status: s.status,
  };
}

export type SatislarPageData = { groups: SaleGroup[]; total: number; page: number };

export async function loadSatislarPage(
  companyId: string,
  params: SalesFilterParams,
  requestedPage: number
): Promise<SatislarPageData> {
  const allSales = await fetchFilteredSales(companyId, params);

  // Fetch the contract meta (number + authoritative contract date) for every
  // distinct contractId present in the filtered sales. Company-scoped as always.
  const contractIds = [
    ...new Set(allSales.map((s) => s.contractId).filter((id): id is string => !!id)),
  ];
  const contracts = contractIds.length
    ? await prisma.contract.findMany({
        where: { id: { in: contractIds }, companyId },
        select: { id: true, contractNumber: true, contractDate: true, cancelledAt: true },
      })
    : [];
  const contractMap = new Map(contracts.map((c) => [c.id, c]));

  // Group the (contractDate-desc ordered) sales into display groups:
  //  • null contractId → its own single-line group (plain row).
  //  • real contractId → one grouped contract with N daire lines, placed at the
  //    position of its first-seen sale so ordering stays stable.
  const groups: SaleGroup[] = [];
  const groupIndexByContract = new Map<string, number>();
  for (const s of allSales) {
    if (!s.contractId) {
      groups.push({ kind: "single", line: toLine(s) });
      continue;
    }
    const existing = groupIndexByContract.get(s.contractId);
    if (existing === undefined) {
      const c = contractMap.get(s.contractId);
      groupIndexByContract.set(s.contractId, groups.length);
      groups.push({
        kind: "contract",
        contractId: s.contractId,
        contractNumber: c?.contractNumber ?? "—",
        contractDate: (c?.contractDate ?? s.contractDate).toISOString(),
        cancelled: c?.cancelledAt != null,
        lines: [toLine(s)],
      });
    } else {
      (groups[existing] as Extract<SaleGroup, { kind: "contract" }>).lines.push(
        toLine(s)
      );
    }
  }

  const total = groups.length;
  // Kayıtlı sayfa artık yoksa (ör. veri azaldı) son sayfaya düş — boş sayfa açılmasın.
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), lastPage);
  return {
    groups: groups.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total,
    page,
  };
}
