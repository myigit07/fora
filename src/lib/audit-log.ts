import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import type { AuditAction, AuditEntityType, Role, Prisma } from "@/generated/prisma/client";
import { errorSummary } from "@/lib/log-safe";
import { clientIpFrom } from "@/lib/client-ip";
import { maybeMaskExpiredAuditIps } from "@/lib/audit-retention";

type AuditLogInput = {
  companyId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  userRole?: Role | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId?: string | null;
  entityName?: string | null;
  oldValues?: Prisma.InputJsonValue | null;
  newValues?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue | null;
};

async function requestContext() {
  try {
    const h = await headers();
    return {
      ipAddress: clientIpFrom(h),
      userAgent: h.get("user-agent"),
    };
  } catch {
    // headers() throws outside a request scope (e.g. a background job) —
    // audit logging must degrade gracefully, not break the caller.
    return { ipAddress: null, userAgent: null };
  }
}

/**
 * Writes one audit trail row. Never throws — a logging failure must never
 * break the business action that triggered it, so every error is swallowed
 * (and reported to stderr for ops visibility) rather than propagated.
 */
export async function createAuditLog(input: AuditLogInput): Promise<void> {
  // Retention: masks IPs on rows older than 12 months, at most once a day (no-op otherwise).
  maybeMaskExpiredAuditIps();
  try {
    const { ipAddress, userAgent } = await requestContext();
    await prisma.auditLog.create({
      data: {
        companyId: input.companyId ?? null,
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        userRole: input.userRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        entityName: input.entityName ?? null,
        oldValues: input.oldValues ?? undefined,
        newValues: input.newValues ?? undefined,
        metadata: input.metadata ?? undefined,
        ipAddress,
        userAgent,
      },
    });
  } catch (e) {
    console.error("Denetim kaydı yazılamadı:", errorSummary(e));
  }
}

/**
 * Human-readable label for a sale ("Ahmet Yılmaz - D-26"), used as
 * AuditLog.entityName for actions that only carry a saleId (collections,
 * commission payments, extra works, cancellation) and didn't already load
 * the customer/apartment names for some other reason.
 */
export async function getSaleAuditLabel(saleId: string): Promise<string | undefined> {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      // v2: buyer name(s) from the contract's uniform buyer list.
      contract: {
        select: {
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      apartment: { select: { unitNo: true } },
    },
  });
  if (!sale) return undefined;
  return `${saleBuyerDisplayName(sale)} - ${sale.apartment.unitNo}`;
}

/**
 * Flattens a Prisma row into plain JSON-safe values for oldValues/newValues:
 * Decimal -> number, Date -> ISO string. Recurses through nested
 * objects/arrays (e.g. an `include`d relation) so callers can pass a raw
 * Prisma result directly instead of hand-building a plain object.
 */
/**
 * toAuditJson + gizli `_currency` (sözleşme para birimi). Satış/Tahsilat/Komisyon
 * satırları para birimini kendileri taşımaz; log gösterimi (audit-log-display)
 * para alanlarını bu birimle biçimler. "_" önekli anahtarlar listelenmez.
 */
export function toAuditJsonWithCurrency(
  value: unknown,
  currency: string
): Prisma.InputJsonValue | null {
  const json = toAuditJson(value);
  if (json && typeof json === "object" && !Array.isArray(json)) {
    return { ...(json as Record<string, Prisma.InputJsonValue | null>), _currency: currency };
  }
  return json;
}

export function toAuditJson(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === "object" &&
    "toNumber" in (value as Record<string, unknown>) &&
    typeof (value as { toNumber: unknown }).toNumber === "function"
  ) {
    return (value as { toNumber: () => number }).toNumber();
  }
  if (Array.isArray(value)) {
    return value.map((v) => toAuditJson(v)) as Prisma.InputJsonValue;
  }
  if (typeof value === "object") {
    const result: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      result[key] = toAuditJson(v);
    }
    return result as Prisma.InputJsonValue;
  }
  return value as Prisma.InputJsonValue;
}
