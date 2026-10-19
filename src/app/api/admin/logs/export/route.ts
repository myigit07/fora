import { NextRequest, NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { sanitizeRow } from "@/lib/excel/sanitize-cell";
import { AUDIT_ACTION_LABELS, AUDIT_ENTITY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { buildAuditLogWhere } from "@/lib/audit-log-filters";
import { createAuditLog } from "@/lib/audit-log";

// Hard cap so a filterless export from a large deployment can't build an
// unbounded in-memory workbook — matches the spirit of the Excel-import row
// cap (MAX_IMPORT_ROWS) on the other side of the app.
const MAX_EXPORT_ROWS = 10_000;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  if (!(await hasAdminSession())) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const where = buildAuditLogWhere({
    companyId: sp.get("companyId") ?? undefined,
    userQuery: sp.get("userQuery") ?? undefined,
    action: sp.get("action") ?? undefined,
    entityType: sp.get("entityType") ?? undefined,
    dateFrom: sp.get("dateFrom") ?? undefined,
    dateTo: sp.get("dateTo") ?? undefined,
  });

  const logs = await prisma.auditLog.findMany({
    where,
    include: { company: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: MAX_EXPORT_ROWS,
  });

  const rows = logs.map((l) =>
    sanitizeRow({
      Tarih: l.createdAt.toLocaleString("tr-TR"),
      Şirket: l.company?.name ?? "-",
      Kullanıcı: l.userEmail ?? "-",
      Rol: l.userRole ? (ROLE_LABELS[l.userRole] ?? l.userRole) : "-",
      İşlem: AUDIT_ACTION_LABELS[l.action] ?? l.action,
      "Varlık Türü": AUDIT_ENTITY_TYPE_LABELS[l.entityType] ?? l.entityType,
      Varlık: l.entityName ?? "-",
      "IP Adresi": l.ipAddress ?? "-",
    })
  );

  await createAuditLog({
    action: "EXPORT",
    entityType: "ADMIN",
    entityName: "Denetim kayıtları (Excel)",
    metadata: { source: "admin_panel", rows: rows.length, filters: Object.fromEntries(sp.entries()) },
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Denetim Kayıtları");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition("denetim-kayitlari.xlsx"),
    },
  });
}
