import type { AuditAction, AuditEntityType, Prisma } from "@/generated/prisma/client";
import { createAuditLog } from "@/lib/audit-log";
import { getClientIp } from "@/lib/client-ip";
import { maskIp } from "@/lib/login-limits";
import type { getCurrentUser } from "@/lib/session";

// Audit rows for data leaving the app: bulk exports / PDF downloads (EXPORT) and
// sensitive files opened through /api/dosyalar (DOWNLOAD). One row per request
// that actually produced the file — never per page render. Only metadata: what
// was exported, row count / scope, masked IP — never the exported content.

type AuditUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

type AccessAudit = {
  action: Extract<AuditAction, "EXPORT" | "DOWNLOAD">;
  entityType: AuditEntityType;
  /** Short machine name of what left the app, e.g. "satislar-excel", "pasaport". */
  kind: string;
  format: "xlsx" | "pdf" | "file";
  entityId?: string | null;
  entityName?: string | null;
  rowCount?: number;
  scope?: Record<string, Prisma.InputJsonValue | null>;
};

export async function auditDataAccess(user: AuditUser, a: AccessAudit): Promise<void> {
  await createAuditLog({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    action: a.action,
    entityType: a.entityType,
    entityId: a.entityId ?? null,
    entityName: a.entityName ?? null,
    metadata: {
      kind: a.kind,
      format: a.format,
      ...(a.rowCount !== undefined ? { rowCount: a.rowCount } : {}),
      ...(a.scope ? { scope: a.scope } : {}),
      ip: maskIp(await getClientIp()),
    },
  });
}

/**
 * The filter scope of an export for the audit row. Free-text filters (a customer
 * name typed into search …) are recorded only as "set", never their value.
 */
export function exportScope(
  get: (key: string) => string | null,
  keys: readonly string[],
  freeTextKeys: readonly string[] = []
): Record<string, string | boolean> {
  const scope: Record<string, string | boolean> = {};
  for (const k of keys) {
    const v = get(k);
    if (v) scope[k] = v;
  }
  for (const k of freeTextKeys) {
    if (get(k)) scope[k] = true;
  }
  return scope;
}
