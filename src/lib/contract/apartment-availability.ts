import { Prisma } from "@/generated/prisma/client";
import { UserError } from "@/lib/user-error";

// One apartment = at most one AKTIF sale. The DB enforces it with the partial
// unique index below (migration 20261019120000_sale_active_apartment_unique); the
// in-transaction check gives a readable error and serializes concurrent creates.
export const ACTIVE_SALE_INDEX = "sales_apartment_id_active_key";
export const ACTIVE_SALE_CONFLICT_ERROR = "Bu daire için zaten aktif bir satış var.";

// Must run inside the transaction that inserts/moves the Sale. Row-locks the
// apartments (sorted, so two requests can't deadlock), then rejects any apartment
// that already has an AKTIF sale (other than `exceptSaleId`, the sale being edited).
// Returns an error message, or null when every apartment is free.
export async function lockApartmentsForActiveSale(
  tx: Prisma.TransactionClient,
  apartmentIds: string[],
  options: { exceptSaleId?: string } = {}
): Promise<string | null> {
  const ids = [...new Set(apartmentIds)].sort();
  if (ids.length !== apartmentIds.length) return ACTIVE_SALE_CONFLICT_ERROR;
  await tx.$queryRaw`SELECT id FROM apartments WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  const taken = await tx.sale.findFirst({
    where: {
      apartmentId: { in: ids },
      status: "AKTIF",
      ...(options.exceptSaleId ? { id: { not: options.exceptSaleId } } : {}),
    },
    select: { apartment: { select: { unitNo: true } } },
  });
  return taken ? `Daire ${taken.apartment.unitNo} için zaten aktif bir satış var.` : null;
}

// True for the unique violation of ACTIVE_SALE_INDEX — the last line of defense if
// a write path skipped lockApartmentsForActiveSale.
export function isActiveSaleConflict(e: unknown): boolean {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") return false;
  const meta = JSON.stringify(e.meta ?? {});
  return meta.includes(ACTIVE_SALE_INDEX) || meta.includes("apartment_id") || meta.includes("apartmentId");
}

// Thrown inside a transaction to roll it back with a user-facing message.
export class ActiveSaleConflictError extends UserError {}

// Maps either conflict form to its user-facing message (null = some other error).
export function activeSaleConflictMessage(e: unknown): string | null {
  if (e instanceof ActiveSaleConflictError) return e.message;
  if (isActiveSaleConflict(e)) return ACTIVE_SALE_CONFLICT_ERROR;
  return null;
}
