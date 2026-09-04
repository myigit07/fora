import type { Prisma } from "@/generated/prisma/client";

// ── DEPRECATED BRIDGE (v2) ───────────────────────────────────────────────────
// The "primary buyer" concept (Sale.customerId) is being removed. Until every
// read-site is migrated to Contract.customers (end of Faz 3), Sale.customerId is
// kept required and auto-synced: it always mirrors the first ContractCustomer
// (by sortOrder) of the Sale's contract. This whole file is intended to be
// deleted once Sale.customerId is dropped.
//
// Lives in a plain (non-"use server") module so it can be shared by both server
// -action files — a `tx`-taking helper can't be a Server Action (its argument
// isn't serializable), so it must not be exported from a "use server" file.

// Mirror a contract's sortOrder-0 buyer onto EVERY Sale.customerId under it.
// Call after any change to the contract's ContractCustomer list (add/remove/
// reorder buyers) or after adding a Sale to the contract. No-op if the contract
// has no buyers (shouldn't happen — a contract always has >= 1 buyer).
export async function syncSaleCustomerIds(
  tx: Prisma.TransactionClient,
  contractId: string,
) {
  const primary = await tx.contractCustomer.findFirst({
    where: { contractId },
    orderBy: { sortOrder: "asc" },
    select: { customerId: true },
  });
  if (!primary) return;
  await tx.sale.updateMany({
    where: { contractId },
    data: { customerId: primary.customerId },
  });
}

// Reconcile a contract's PRIMARY buyer (ContractCustomer sortOrder-0) with a
// chosen customer — used by the single-sale edit form, whose one "Müşteri" field
// still maps to the contract's primary buyer. Non-destructive to the other
// buyers: promotes the customer if already present, else swaps the primary slot.
// Then re-syncs every Sale.customerId. (Kept for the legacy single-sale EDIT path;
// full buyer management happens via replaceContractBuyers at the contract level.)
export async function reconcileContractPrimaryBuyer(
  tx: Prisma.TransactionClient,
  contractId: string,
  newPrimaryId: string,
) {
  const links = await tx.contractCustomer.findMany({
    where: { contractId },
    orderBy: { sortOrder: "asc" },
    select: { customerId: true },
  });
  const ids = links.map((l) => l.customerId);

  if (ids.length === 0) {
    await tx.contractCustomer.create({ data: { contractId, customerId: newPrimaryId, sortOrder: 0 } });
  } else if (ids[0] === newPrimaryId) {
    // Already primary — nothing to do.
  } else if (ids.includes(newPrimaryId)) {
    const ordered = [newPrimaryId, ...ids.filter((id) => id !== newPrimaryId)];
    for (let i = 0; i < ordered.length; i++) {
      await tx.contractCustomer.updateMany({ where: { contractId, customerId: ordered[i] }, data: { sortOrder: i } });
    }
  } else {
    // New primary not among buyers → replace the old primary slot with it.
    const oldPrimary = ids[0];
    await tx.contractCustomer.deleteMany({ where: { contractId, customerId: oldPrimary } });
    const rest = ids.filter((id) => id !== oldPrimary);
    await tx.contractCustomer.create({ data: { contractId, customerId: newPrimaryId, sortOrder: 0 } });
    for (let i = 0; i < rest.length; i++) {
      await tx.contractCustomer.updateMany({ where: { contractId, customerId: rest[i] }, data: { sortOrder: i + 1 } });
    }
  }

  await syncSaleCustomerIds(tx, contractId);
}

// Replace a contract's full buyer list (ContractCustomer) with `buyers` (ordered;
// index 0 = the one mirrored onto Sale.customerId), then re-sync Sale.customerId.
// A delete-and-recreate keeps the write path simple; ContractCustomer is pure
// display/legal metadata so there are no dependent rows to preserve.
export async function replaceContractBuyers(
  tx: Prisma.TransactionClient,
  contractId: string,
  buyers: { customerId: string; ownershipPercent?: number | null }[],
) {
  await tx.contractCustomer.deleteMany({ where: { contractId } });
  for (let i = 0; i < buyers.length; i++) {
    await tx.contractCustomer.create({
      data: {
        contractId,
        customerId: buyers[i].customerId,
        sortOrder: i,
        ownershipPercent: buyers[i].ownershipPercent ?? null,
      },
    });
  }
  await syncSaleCustomerIds(tx, contractId);
}
