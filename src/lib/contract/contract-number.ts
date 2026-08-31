// Human-readable contract numbering for the Sözleşme layer.
//
// Format: `{year}-{seq}` with a 4-digit zero-padded sequence, e.g. "2026-0001".
// This matches common Turkish real-estate practice (a yearly running number) and
// resets each calendar year. The sequence is per-company and gap-free, backed by
// the ContractCounter table (one row per company+year) so concurrent creates
// can't collide — see reserveContractNumber below.
import type { Prisma } from "@/generated/prisma/client";

const SEQ_PAD = 4;

/**
 * Pure formatter — no DB. Turns a year + sequence into the display string.
 * Sequences beyond 9999 keep all their digits (padding is a minimum, not a cap).
 */
export function formatContractNumber(year: number, seq: number): string {
  return `${year}-${String(seq).padStart(SEQ_PAD, "0")}`;
}

/**
 * Atomically reserve the next contract number for a company in the given year.
 * MUST run inside a transaction (`prisma.$transaction`) alongside the Contract
 * insert so the reserved sequence and the row commit together. Wired up in F2 —
 * present now so the numbering contract is fixed from the start.
 */
export async function reserveContractNumber(
  tx: Prisma.TransactionClient,
  companyId: string,
  when: Date = new Date(),
): Promise<{ year: number; seq: number; contractNumber: string }> {
  const year = when.getFullYear();
  const counter = await tx.contractCounter.upsert({
    where: { companyId_year: { companyId, year } },
    create: { companyId, year, lastSeq: 1 },
    update: { lastSeq: { increment: 1 } },
  });
  return {
    year,
    seq: counter.lastSeq,
    contractNumber: formatContractNumber(year, counter.lastSeq),
  };
}
