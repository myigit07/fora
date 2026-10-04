import { NextRequest, NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { sanitizeRow } from "@/lib/excel/sanitize-cell";
import { AUDIT_ACTION_LABELS, AUDIT_ENTITY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { buildAuditLogWhere } from "@/lib/audit-log-filters";

// Hard cap so a filterless export can't build an unbounded in-memory workbook
// — mirrors MAX_EXPORT_ROWS in /api/admin/logs/export.
const MAX_EXPORT_ROWS = 10_000;

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  // GEÇİCİ (2026-09-11): SATIS de erişebilir — FINANS/YONETICI ile eşit (kullanıcı
  // kararı). KALICI hâlde son `&& user.role !== "SATIS"` kaldırılmalı. bkz. CLAUDE.md.
  if (user.role !== "YONETICI" && user.role !== "FINANS" && user.role !== "SATIS") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const actionParam = sp.get("action");
  // companyId comes from the session, never from the query string.
  const where = buildAuditLogWhere({
    companyId: user.companyId,
    userId: sp.get("userId") ?? undefined,
    action: actionParam && actionParam in AUDIT_ACTION_LABELS ? actionParam : undefined,
    dateFrom: sp.get("dateFrom") ?? undefined,
    dateTo: sp.get("dateTo") ?? undefined,
  });

  const logs = await prisma.auditLog.findMany({
    where,
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: MAX_EXPORT_ROWS,
  });

  const rows = logs.map((l) =>
    sanitizeRow({
      Tarih: l.createdAt.toLocaleString("tr-TR"),
      Kullanıcı: l.user?.name ?? l.userEmail ?? "-",
      Rol: l.userRole ? (ROLE_LABELS[l.userRole] ?? l.userRole) : "-",
      İşlem: AUDIT_ACTION_LABELS[l.action] ?? l.action,
      "Kayıt Türü": AUDIT_ENTITY_TYPE_LABELS[l.entityType] ?? l.entityType,
      Detay: l.entityName ?? "-",
    })
  );

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Log Kayıtları");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition("log-kayitlari.xlsx"),
    },
  });
}
