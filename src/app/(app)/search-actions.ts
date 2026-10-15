"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { formatBuyerNameList, saleBuyerDisplayName } from "@/lib/contract/buyer-names";

// A DAIRE_BAZLI / legacy sale matches as its own per-apartment row (per-sale
// collection). An ORTAK contract collapses to ONE row regardless of how many of
// its apartments matched — tahsilat there is contract-level, so the row carries
// the contractId + every apartment number in the contract.
export type SaleSearchResult =
  | {
      kind: "sale";
      id: string; // saleId
      // Parent contract id → "Detaylar" opens the Sözleşme Kartı. Null only for
      // legacy null-contract sales (none remain after the F3 reseed).
      contractId: string | null;
      customerName: string;
      unitNo: string;
      projectName: string;
      // Parent contract number; null only for legacy null-contract sales.
      contractNumber: string | null;
      // Faz 5c: parent contract is cancelled (read-only) → suppress Tahsilat + tag.
      cancelled: boolean;
    }
  | {
      kind: "ortak";
      contractId: string;
      contractNumber: string;
      customerName: string;
      unitNos: string[]; // ALL apartments in the contract
      projectName: string;
      cancelled: boolean;
    };

// Fetch more raw matches than we show, because several apartments of one ORTAK
// contract can match and then collapse into a single row.
const SEARCH_MATCH_LIMIT = 24;
const SEARCH_RESULT_LIMIT = 8;

export async function searchSales(query: string): Promise<SaleSearchResult[]> {
  const user = await requirePermission("search.use");
  const trimmed = query.trim();
  if (!trimmed) return [];

  const matches = await prisma.sale.findMany({
    where: {
      companyId: user.companyId,
      OR: [
        // Match ANY contract buyer's name (ContractCustomer, v2's uniform list).
        { contract: { customers: { some: { customer: { name: { contains: trimmed, mode: "insensitive" } } } } } },
        { apartment: { unitNo: { contains: trimmed, mode: "insensitive" } } },
        // Contract number, full ("2026-0088") or partial ("0088").
        { contract: { contractNumber: { contains: trimmed, mode: "insensitive" } } },
      ],
    },
    select: {
      id: true,
      contractId: true,
      // v2: buyer name(s) from the contract's uniform buyer list + mode/number so
      // ORTAK rows can collapse to the contract and drive contract-level tahsilat.
      contract: {
        select: {
          paymentEntryMode: true,
          contractNumber: true,
          cancelledAt: true,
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
    take: SEARCH_MATCH_LIMIT,
  });

  // Preserve contractDate-desc order while collapsing ORTAK contracts to their
  // first appearance. Non-ORTAK sales pass through one row each.
  type OrtakToken = {
    t: "ortak";
    contractId: string;
    contractNumber: string;
    customerName: string;
    projectName: string;
    cancelled: boolean;
  };
  type SaleToken = { t: "sale"; row: Extract<SaleSearchResult, { kind: "sale" }> };
  const tokens: (OrtakToken | SaleToken)[] = [];
  const seenOrtak = new Set<string>();

  for (const s of matches) {
    const isOrtak = s.contract?.paymentEntryMode === "ORTAK" && s.contractId != null;
    if (isOrtak) {
      if (seenOrtak.has(s.contractId!)) continue;
      seenOrtak.add(s.contractId!);
      tokens.push({
        t: "ortak",
        contractId: s.contractId!,
        contractNumber: s.contract!.contractNumber,
        customerName: formatBuyerNameList(
          s.contract!.customers.map((c) => c.customer.name)
        ),
        projectName: s.project.name,
        cancelled: s.contract!.cancelledAt != null,
      });
    } else {
      tokens.push({
        t: "sale",
        row: {
          kind: "sale",
          id: s.id,
          contractId: s.contractId,
          customerName: saleBuyerDisplayName(s),
          unitNo: s.apartment.unitNo,
          projectName: s.project.name,
          contractNumber: s.contract?.contractNumber ?? null,
          cancelled: s.contract?.cancelledAt != null,
        },
      });
    }
  }

  // For the collapsed ORTAK rows, resolve the FULL apartment list of each contract
  // (not just the matched apartments).
  const ortakIds = tokens.filter((t) => t.t === "ortak").map((t) => t.contractId);
  const unitMap = new Map<string, string[]>();
  if (ortakIds.length > 0) {
    const contracts = await prisma.contract.findMany({
      where: { id: { in: ortakIds }, companyId: user.companyId },
      select: {
        id: true,
        sales: { select: { apartment: { select: { unitNo: true } } } },
      },
    });
    for (const c of contracts) {
      unitMap.set(
        c.id,
        c.sales
          .map((s) => s.apartment.unitNo)
          .sort((a, b) => a.localeCompare(b, "tr"))
      );
    }
  }

  const rows: SaleSearchResult[] = tokens.map((tk) =>
    tk.t === "sale"
      ? tk.row
      : {
          kind: "ortak",
          contractId: tk.contractId,
          contractNumber: tk.contractNumber,
          customerName: tk.customerName,
          unitNos: unitMap.get(tk.contractId) ?? [],
          projectName: tk.projectName,
          cancelled: tk.cancelled,
        }
  );

  return rows.slice(0, SEARCH_RESULT_LIMIT);
}
