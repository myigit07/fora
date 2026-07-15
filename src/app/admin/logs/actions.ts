"use server";

import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "@/lib/admin-secret";
import { buildAuditLogWhere, type AuditLogFilters } from "@/lib/audit-log-filters";

const PAGE_SIZE = 50;

export type { AuditLogFilters };

export type AuditLogRow = {
  id: string;
  createdAt: string;
  companyName: string | null;
  userEmail: string | null;
  userRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  entityName: string | null;
  oldValues: unknown;
  newValues: unknown;
  metadata: unknown;
  ipAddress: string | null;
};

export type FetchAuditLogsResult =
  | { error: string }
  | { success: true; rows: AuditLogRow[]; total: number; page: number; pageSize: number };

export async function fetchAuditLogs(
  secret: string,
  filters: AuditLogFilters
): Promise<FetchAuditLogsResult> {
  if (!isValidAdminSecret(secret)) {
    return { error: "Yetkisiz erişim." };
  }

  const page = Math.max(1, filters.page ?? 1);
  const where = buildAuditLogWhere(filters);

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { company: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    success: true,
    rows: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      companyName: r.company?.name ?? null,
      userEmail: r.userEmail,
      userRole: r.userRole,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      entityName: r.entityName,
      oldValues: r.oldValues,
      newValues: r.newValues,
      metadata: r.metadata,
      ipAddress: r.ipAddress,
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}
