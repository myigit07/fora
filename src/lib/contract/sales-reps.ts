// Sözleşme satış temsilcileri (Madde 3) — İlk + Güncel, ikisi de çoklu (1+ kişi) ve
// Sözleşme seviyesinde. Plain modül (ne "use server" ne client).
//   • İlk Satış Temsilcisi (ContractInitialSalesRep) — sözleşmeyi yapan temsilci;
//     oluşturulurken yazılır, bir daha DEĞİŞMEZ.
//   • Güncel Satış Temsilcisi (ContractCurrentSalesRep) — şu an sorumlu kişi(ler);
//     İlk'in kopyası olarak başlar, Sözleşme Kartı'ndan eklenir/çıkarılır. Raporlar
//     bunu kullanır. Her ekleme/çıkarma ContractSalesRepHistory'ye append-only yazılır.
import type { Prisma } from "@/generated/prisma/client";

export type SalesRepPerson = { id: string; name: string; isActive: boolean };

// Prisma select fragments — every reader includes the reps the same way.
export const INITIAL_SALES_REPS_SELECT = {
  orderBy: { sortOrder: "asc" },
  select: { user: { select: { id: true, name: true, isActive: true } } },
} satisfies Prisma.Contract$initialSalesRepsArgs;

export const CURRENT_SALES_REPS_SELECT = {
  orderBy: { addedAt: "asc" },
  select: { user: { select: { id: true, name: true, isActive: true } } },
} satisfies Prisma.Contract$currentSalesRepsArgs;

export function toSalesRepPeople(rows: { user: SalesRepPerson }[] | null | undefined): SalesRepPerson[] {
  return (rows ?? []).map((r) => r.user);
}

/** "Ahmet, Mehmet (pasif)" — a single cell/line; null when nobody is assigned. */
export function formatSalesRepNames(people: SalesRepPerson[]): string | null {
  if (people.length === 0) return null;
  return people.map((p) => (p.isActive ? p.name : `${p.name} (pasif)`)).join(", ");
}

/**
 * Writes a new contract's reps inside the create transaction: the İlk set, the
 * Güncel set as a copy of it, and one ADDED history row per Güncel member (so the
 * history alone reproduces the current list). `userIds` must already be
 * tenant/active-verified and de-duplicated by the caller.
 */
export async function createContractSalesReps(
  tx: Prisma.TransactionClient,
  contractId: string,
  people: { id: string; name: string }[],
  actor: { id: string; name: string },
) {
  await tx.contractInitialSalesRep.createMany({
    data: people.map((p, i) => ({ contractId, userId: p.id, sortOrder: i })),
  });
  await tx.contractCurrentSalesRep.createMany({
    data: people.map((p) => ({ contractId, userId: p.id })),
  });
  await tx.contractSalesRepHistory.createMany({
    data: people.map((p) => ({
      contractId,
      userId: p.id,
      userName: p.name,
      action: "ADDED" as const,
      changedById: actor.id,
      changedByName: actor.name,
    })),
  });
}

/**
 * Copies an existing contract's İlk + Güncel reps onto a NEW contract (a daire
 * split off into its own contract keeps the same people). The Güncel copy gets
 * ADDED history rows on the new contract, attributed to `actor`.
 */
export async function copyContractSalesReps(
  tx: Prisma.TransactionClient,
  fromContractId: string,
  toContractId: string,
  actor: { id: string; name: string },
) {
  const [initial, current] = await Promise.all([
    tx.contractInitialSalesRep.findMany({
      where: { contractId: fromContractId },
      orderBy: { sortOrder: "asc" },
      select: { userId: true, sortOrder: true },
    }),
    tx.contractCurrentSalesRep.findMany({
      where: { contractId: fromContractId },
      orderBy: { addedAt: "asc" },
      select: { userId: true, user: { select: { name: true } } },
    }),
  ]);
  await tx.contractInitialSalesRep.createMany({
    data: initial.map((r) => ({ contractId: toContractId, userId: r.userId, sortOrder: r.sortOrder })),
  });
  await tx.contractCurrentSalesRep.createMany({
    data: current.map((r) => ({ contractId: toContractId, userId: r.userId })),
  });
  await tx.contractSalesRepHistory.createMany({
    data: current.map((r) => ({
      contractId: toContractId,
      userId: r.userId,
      userName: r.user.name,
      action: "ADDED" as const,
      changedById: actor.id,
      changedByName: actor.name,
    })),
  });
}
