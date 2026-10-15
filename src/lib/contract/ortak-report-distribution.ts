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
  /** Gerçek EUR (tahsilat günü kuru) — gerçekleşen tahsilat listeleri için. */
  amountEur: number;
  /** Borçtan düşen tutar, SÖZLEŞME para biriminde — tahsil edilen/kalan/FIFO için. */
  contractAmount: number;
  paymentMethod: "BANKA" | "NAKIT";
}

/**
 * ORTAK sözleşmede sözleşme düzeyindeki bir tutarın (tahsilat toplamı vb.) daire
 * paylarını satış fiyatı oranında, kuruşu kuruşuna (Hamilton) dağıtır. Ağırlık
 * sözleşmenin TÜM daireleridir — filtrelenmiş bir liste değil — böylece tek bir
 * daire gösterilse de payı doğru kalır. Satış Sözleşmeleri listesi ve Daire Kartı
 * bununla ORTAK tahsilatı gösterir (önceden %0 görünüyordu).
 */
export function ortakShares(
  contractSales: readonly { id: string; price: number }[],
  total: number
): Map<string, number> {
  return new Map(
    distributeByPriceRatio(
      total,
      contractSales.map((s) => ({ id: s.id, priceEur: s.price }))
    ).map((s) => [s.id, s.amountEur])
  );
}

/** A contract-level collection kept WHOLE on a representative apartment row. */
export interface OrtakLedgerCollection extends OrtakCollectionRow {
  ortak: { unitNosLabel: string; contractNumber: string | null };
}

export interface OrtakSaleLedger {
  installments: OrtakInstallmentRow[];
  collections: OrtakLedgerCollection[];
  /** Dairenin payı — borçtan düşen tutar (sözleşme para birimi). */
  totalCollected: number;
  /** Dairenin payı — gerçek EUR (tahsilat günü kuru), rapor "Tahsil Edilen". */
  totalCollectedEur: number;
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
    ledgers.set(s.id, { installments: [], collections: [], totalCollected: 0, totalCollectedEur: 0 });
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
  // Borçtan düşen tutar (sözleşme para birimi) — taksitlerle aynı birimde.
  const collectedTotal = sharedCollections.reduce((sum, c) => sum + c.contractAmount, 0);
  for (const share of distributeByPriceRatio(collectedTotal, weights)) {
    ledgers.get(share.id)!.totalCollected = share.amountEur;
  }
  // Gerçek EUR toplamı da aynı oranla (kuruş-tam) dağıtılır.
  const collectedEurTotal = sharedCollections.reduce((sum, c) => sum + c.amountEur, 0);
  for (const share of distributeByPriceRatio(collectedEurTotal, weights)) {
    ledgers.get(share.id)!.totalCollectedEur = share.amountEur;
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
      contractAmount: coll.contractAmount,
      paymentMethod: coll.paymentMethod,
      ortak: { unitNosLabel, contractNumber },
    });
  }

  return ledgers;
}
