import type { Prisma, AuditAction, AuditEntityType } from "@/generated/prisma/client";
import { parseRangeStart, parseRangeEnd } from "@/lib/date-range";

export type AuditLogFilters = {
  companyId?: string;
  userId?: string;
  userQuery?: string;
  action?: string;
  entityType?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
};

export function buildAuditLogWhere(filters: AuditLogFilters): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (filters.companyId) where.companyId = filters.companyId;
  if (filters.userId) where.userId = filters.userId;
  if (filters.userQuery)
    where.userEmail = { contains: filters.userQuery, mode: "insensitive" };
  if (filters.action) where.action = filters.action as AuditAction;
  if (filters.entityType) where.entityType = filters.entityType as AuditEntityType;
  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {
      // Çıplak YYYY-MM-DD → Türkiye günü (date-range.ts, sunucu TZ'sinden bağımsız).
      ...(filters.dateFrom ? { gte: parseRangeStart(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { lte: parseRangeEnd(filters.dateTo) } : {}),
    };
  }
  return where;
}
