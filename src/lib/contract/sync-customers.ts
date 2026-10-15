import type { Prisma } from "@/generated/prisma/client";

// Contract-level buyer (ContractCustomer) management helpers shared by both
// server-action files. Lives in a plain (non-"use server") module so a
// `tx`-taking helper can be reused across actions (a tx argument isn't
// serializable, so it must not be exported from a "use server" file).
//
// v2/Faz 3: the deprecated Sale.customerId bridge has been removed — these helpers
// now ONLY manage the contract's uniform buyer list.

// Reconcile a contract's PRIMARY buyer (ContractCustomer sortOrder-0) with a
// chosen customer — used by the single-sale edit form, whose one "Müşteri" field
// maps to the contract's primary buyer. Non-destructive to the other buyers:
// promotes the customer if already present, else swaps the primary slot.
export async function reconcileContractPrimaryBuyer(
  tx: Prisma.TransactionClient,
  contractId: string,
  newPrimaryId: string,
) {
  const links = await tx.contractCustomer.findMany({
    where: { contractId },
    orderBy: { sortOrder: "asc" },
    select: { customerId: true, ownershipPercent: true },
  });
  const ids = links.map((l) => l.customerId);

  if (ids.length === 0) {
    // Tek alıcı → mülkiyet payı 100.
    await tx.contractCustomer.create({
      data: { contractId, customerId: newPrimaryId, sortOrder: 0, ownershipPercent: 100 },
    });
  } else if (ids[0] === newPrimaryId) {
    // Already primary — nothing to do.
  } else if (ids.includes(newPrimaryId)) {
    const ordered = [newPrimaryId, ...ids.filter((id) => id !== newPrimaryId)];
    for (let i = 0; i < ordered.length; i++) {
      await tx.contractCustomer.updateMany({ where: { contractId, customerId: ordered[i] }, data: { sortOrder: i } });
    }
  } else {
    // New primary not among buyers → replace the old primary slot with it.
    // Yeni alıcı eski birincil alıcının YERİNİ alır → onun mülkiyet payını devralır
    // (paylar toplamı %100 kalır).
    const oldPrimary = ids[0];
    await tx.contractCustomer.deleteMany({ where: { contractId, customerId: oldPrimary } });
    const rest = ids.filter((id) => id !== oldPrimary);
    await tx.contractCustomer.create({
      data: { contractId, customerId: newPrimaryId, sortOrder: 0, ownershipPercent: links[0].ownershipPercent },
    });
    for (let i = 0; i < rest.length; i++) {
      await tx.contractCustomer.updateMany({ where: { contractId, customerId: rest[i] }, data: { sortOrder: i + 1 } });
    }
  }
}

// Replace a contract's full buyer list (ContractCustomer) with `buyers` (ordered;
// index 0 = the primary/first buyer). A delete-and-recreate keeps the write path
// simple; ContractCustomer is pure display/legal metadata so there are no dependent
// rows to preserve.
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
}
