// ORTAK-mode reporting distribution (display/aggregation-only — NEVER persisted).
//
// In ORTAK mode the installment plan and the collections live at the CONTRACT
// level (Installment/Collection.contractId set, saleId NULL), so a per-sale read
// (sale.installments / sale.collections) sees nothing. Every report + the
// dashboard build their figures per-Sale, so an ORTAK contract would show €0
// collected, no installments, and no overdue.
//
// To make ORTAK contracts flow through the existing per-Sale aggregations, this
// helper distributes the contract-level figures DOWN to each apartment by
// sale-price ratio — the exact same price-ratio intent the Sözleşme Kartı's
// "Daire Bazlı Tahsilat (Tahmini)" info card shows (share = salePrice ÷ contract
// total × amount), but made cent-exact via the shared `distributeByPriceRatio`
// (Hamilton) so the per-sale shares always sum back to the contract total to the
// cent (the KPI aggregations must reconcile with no drift):
//   • totalCollected  → distributed per apartment (feeds collected/remaining sums)
//   • installments    → each shared row split per apartment, dueDate preserved
//                       (so FIFO/overdue works per-sale unchanged)
//
// EXCEPTION — the raw collection RECORDS (the transaction-log list behind
// "Gerçekleşen Tahsilat" / "Son Tahsilatlar") are NOT split: a shared collection
// is one real payment event, so it is attached WHOLE (actual amount + date) to a
// single representative apartment of the contract and tagged with the contract's
// apartment list + number, to render as one unified row (mirroring the search
// bar's ORTAK row) instead of N per-apartment slivers.

import { distributeByPriceRatio } from "./distribute";

export interface OrtakSaleWeight {
  id: string;
  salePriceEur: number;
  unitNo: string;
}

export interface OrtakInstallmentRow {
  id: string;
  dueDate: Date;
  amountEur: number;
}

export interface OrtakCollectionRow {
  id: string;
  date: Date;
  amountEur: number;
  paymentMethod: "BANKA" | "NAKIT";
}

/** A contract-level collection kept WHOLE on a representative apartment row. */
export interface OrtakLedgerCollection extends OrtakCollectionRow {
  ortak: { unitNosLabel: string; contractNumber: string | null };
}

export interface OrtakSaleLedger {
  installments: OrtakInstallmentRow[];
  collections: OrtakLedgerCollection[];
  totalCollected: number;
}

/**
 * Distribute one ORTAK contract's shared installments + collected total across
 * its sales by sale-price ratio, and attach the raw collection events (whole) to
 * a single representative apartment. Returns a saleId → distributed-ledger map.
 */
export function distributeOrtakContract(
  sales: OrtakSaleWeight[],
  sharedInstallments: OrtakInstallmentRow[],
  sharedCollections: OrtakCollectionRow[],
  contractNumber: string | null
): Map<string, OrtakSaleLedger> {
  const ledgers = new Map<string, OrtakSaleLedger>();
  for (const s of sales) {
    ledgers.set(s.id, { installments: [], collections: [], totalCollected: 0 });
  }
  if (sales.length === 0) return ledgers;

  const weights = sales.map((s) => ({ id: s.id, priceEur: s.salePriceEur }));

  // Split each shared installment row (preserve dueDate + a unique per-sale id).
  for (const inst of sharedInstallments) {
    const shares = distributeByPriceRatio(inst.amountEur, weights);
    for (const share of shares) {
      if (share.amountEur === 0) continue; // no-op portion — keep FIFO clean
      ledgers.get(share.id)!.installments.push({
        id: `${inst.id}:${share.id}`,
        dueDate: inst.dueDate,
        amountEur: share.amountEur,
      });
    }
  }

  // totalCollected: distributed per apartment (drives collected/remaining KPIs).
  const collectedTotal = sharedCollections.reduce((sum, c) => sum + c.amountEur, 0);
  for (const share of distributeByPriceRatio(collectedTotal, weights)) {
    ledgers.get(share.id)!.totalCollected = share.amountEur;
  }

  // Raw collection EVENTS: kept whole on one representative apartment (the
  // lowest unitNo, deterministic), tagged for a single unified list row.
  const sorted = [...sales].sort((a, b) => a.unitNo.localeCompare(b.unitNo, "tr"));
  const representativeId = sorted[0].id;
  const unitNosLabel = sorted.map((s) => s.unitNo).join(", ");
  const repLedger = ledgers.get(representativeId)!;
  for (const coll of sharedCollections) {
    repLedger.collections.push({
      id: coll.id,
      date: coll.date,
      amountEur: coll.amountEur,
      paymentMethod: coll.paymentMethod,
      ortak: { unitNosLabel, contractNumber },
    });
  }

  return ledgers;
}
