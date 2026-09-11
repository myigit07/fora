"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guards";
import { buildAuditLogWhere } from "@/lib/audit-log-filters";
import { AUDIT_ACTION_LABELS } from "@/lib/labels";

const PAGE_SIZE = 50;

const filtersSchema = z.object({
  userId: z.string().optional(),
  action: z
    .string()
    .refine((v) => v in AUDIT_ACTION_LABELS, "Geçersiz işlem türü.")
    .optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.number().int().min(1).optional(),
});

export type CompanyAuditLogFilters = z.infer<typeof filtersSchema>;

export type CompanyAuditLogRow = {
  id: string;
  createdAt: string;
  userName: string | null;
  userEmail: string | null;
  userRole: string | null;
  action: string;
  entityType: string;
  entityName: string | null;
  oldValues: unknown;
  newValues: unknown;
  metadata: unknown;
};

export type FetchCompanyAuditLogsResult =
  | { error: string }
  | { success: true; rows: CompanyAuditLogRow[]; total: number; page: number; pageSize: number };

export async function fetchCompanyAuditLogs(
  filters: CompanyAuditLogFilters
): Promise<FetchCompanyAuditLogsResult> {
  try {
    const user = await requireUser();
    // GEÇİCİ (2026-09-11): SATIS de erişebilir — FINANS/YONETICI ile eşit (kullanıcı
    // kararı). KALICI hâlde son `&& user.role !== "SATIS"` kaldırılmalı. bkz. CLAUDE.md.
    if (user.role !== "YONETICI" && user.role !== "FINANS" && user.role !== "SATIS") {
      return { error: "Bu sayfa için yetkiniz yok." };
    }

    const parsed = filtersSchema.safeParse(filters);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz filtre." };
    }

    const page = Math.max(1, parsed.data.page ?? 1);
    // companyId comes from the session, never from the client — the tenant
    // boundary of this listing.
    const where = buildAuditLogWhere({ ...parsed.data, companyId: user.companyId });

    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { name: true } } },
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
        userName: r.user?.name ?? null,
        userEmail: r.userEmail,
        userRole: r.userRole,
        action: r.action,
        entityType: r.entityType,
        entityName: r.entityName,
        oldValues: r.oldValues,
        newValues: r.newValues,
        metadata: r.metadata,
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
