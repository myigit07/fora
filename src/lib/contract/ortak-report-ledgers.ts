import { prisma } from "@/lib/prisma";
import {
  distributeOrtakContract,
  type OrtakSaleLedger,
} from "./ortak-report-distribution";

/**
 * For every ORTAK contract present in `sales`, fetch its contract-level
 * installments + collections and distribute them across the contract's sales by
 * price ratio (cent-exact). Returns a saleId → distributed-ledger map (empty when
 * there are no ORTAK contracts).
 *
 * Shared by every SaleForReports producer (the report loader, the dashboard
 * loader, and the WhatsApp finance bot) so ORTAK contracts — whose installments
 * and collections live at the Contract level (saleId NULL) — are reflected in
 * collected / remaining / overdue / expected / realized figures everywhere,
 * identically. Display/aggregation-only: nothing is persisted.
 */
export async function buildOrtakLedgers(
  companyId: string,
  sales: {
    id: string;
    contractId: string | null;
    salePrice: unknown;
    apartment: { unitNo: string };
    contract: { paymentEntryMode?: string | null } | null;
  }[]
): Promise<Map<string, OrtakSaleLedger>> {
  // Group the sales of each ORTAK contract (weights = price; label = unitNo).
  const byContract = new Map<
    string,
    { id: string; salePriceEur: number; unitNo: string }[]
  >();
  for (const s of sales) {
    if (s.contract?.paymentEntryMode !== "ORTAK" || !s.contractId) continue;
    const arr = byContract.get(s.contractId) ?? [];
    arr.push({
      id: s.id,
      salePriceEur: Number(s.salePrice),
      unitNo: s.apartment.unitNo,
    });
    byContract.set(s.contractId, arr);
  }

  const ledgers = new Map<string, OrtakSaleLedger>();
  if (byContract.size === 0) return ledgers;

  const contracts = await prisma.contract.findMany({
    where: { id: { in: [...byContract.keys()] }, companyId },
    select: {
      id: true,
      contractNumber: true,
      installments: { select: { id: true, dueDate: true, amount: true } },
      collections: {
        select: {
          id: true,
          collectionDate: true,
          amountEur: true,
          contractAmount: true,
          paymentMethod: true,
        },
        orderBy: { collectionDate: "desc" },
      },
    },
  });

  for (const c of contracts) {
    const contractSales = byContract.get(c.id) ?? [];
    const distributed = distributeOrtakContract(
      contractSales,
      c.installments.map((i) => ({
        id: i.id,
        dueDate: i.dueDate,
        amountEur: Number(i.amount),
      })),
      c.collections.map((col) => ({
        id: col.id,
        date: col.collectionDate,
        amountEur: Number(col.amountEur),
        contractAmount: Number(col.contractAmount),
        paymentMethod: col.paymentMethod,
      })),
      c.contractNumber
    );
    for (const [saleId, ledger] of distributed) ledgers.set(saleId, ledger);
  }

  return ledgers;
}
