"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit-log";
import {
  DAIRELER_SHEET,
  MAX_APARTMENT_IMPORT_FILE_BYTES,
  MAX_APARTMENT_IMPORT_ROWS,
} from "@/lib/excel/apartment-import-columns";
import { validateApartmentRows } from "./import-parser";
import { readXlsxSheetsSafely } from "@/lib/excel/safe-xlsx";
import { actionErrorMessage } from "@/lib/action-error";

export async function importApartments(formData: FormData) {
  try {
    const user = await requirePermission("definitions.import");

    checkRateLimit(`import-apartments:${user.id}`, {
      max: 5,
      windowMs: 10 * 60 * 1000,
    });

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { error: "Dosya bulunamadı." };
    }
    if (file.size > MAX_APARTMENT_IMPORT_FILE_BYTES) {
      return { error: "Dosya 5 MB'den küçük olmalıdır." };
    }

    // Signature, decompressed-size + row caps and isolated, time-boxed parsing:
    // readXlsxSheetsSafely (src/lib/excel/safe-xlsx.ts), same as the sales importer.
    const parsed = await readXlsxSheetsSafely(await file.arrayBuffer(), [
      { name: DAIRELER_SHEET, maxRows: MAX_APARTMENT_IMPORT_ROWS },
    ]);
    if (!parsed.ok) return { error: parsed.error };
    const rawRows = parsed.sheets[DAIRELER_SHEET];
    if (!rawRows) {
      return { error: `"${DAIRELER_SHEET}" sayfası bulunamadı.` };
    }

    const [projects, typeOptions, facadeOptions] = await Promise.all([
      prisma.project.findMany({
        where: { companyId: user.companyId },
        select: {
          id: true,
          name: true,
          apartments: { select: { unitNo: true } },
        },
      }),
      prisma.apartmentTypeOption.findMany({
        where: { companyId: user.companyId, isActive: true },
        select: { name: true },
      }),
      prisma.facadeOption.findMany({
        where: { companyId: user.companyId, isActive: true },
        select: { name: true },
      }),
    ]);

    const { rows } = validateApartmentRows(rawRows, {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        unitNos: p.apartments.map((a) => a.unitNo),
      })),
      typeOptions: typeOptions.map((t) => t.name),
      facadeOptions: facadeOptions.map((f) => f.name),
    });

    const skipped: { rowIndex: number; errors: string[] }[] = rows
      .filter((r) => r.errors.length > 0)
      .map((r) => ({ rowIndex: r.rowIndex, errors: r.errors }));

    let createdCount = 0;

    for (const row of rows) {
      if (row.errors.length > 0) continue;
      try {
        // Yeni-oluştur: daire planı ZORUNLU DEĞİL (bulk-add ile aynı muafiyet;
        // plan sonradan Daire Kartı'ndan eklenir). Durum yalnız MUSAIT/REZERVE.
        const created = await prisma.apartment.create({
          data: {
            projectId: row.projectId!,
            unitNo: row.unitNo!,
            floor: row.floor!,
            type: row.type!,
            orientation: row.orientation ?? null,
            areaM2: row.areaM2!,
            netAreaM2: row.netAreaM2 ?? null,
            bathroomCount: row.bathroomCount ?? null,
            balconyCount: row.balconyCount ?? null,
            listPrice: row.listPriceEur ?? null,
            status: row.status ?? "MUSAIT",
          },
        });
        createdCount++;
        await createAuditLog({
          companyId: user.companyId,
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          action: "CREATE",
          entityType: "APARTMENT",
          entityId: created.id,
          entityName: created.unitNo,
          metadata: { source: "excel-import" },
        });
      } catch {
        // En olası neden: eşzamanlı ekleme / unique [projectId, unitNo] ihlali.
        skipped.push({
          rowIndex: row.rowIndex,
          errors: ["Daire oluşturulamadı (numara zaten kullanılıyor olabilir)."],
        });
      }
    }

    if (createdCount > 0) {
      revalidatePath("/tanimlar/daireler");
    }

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "IMPORT",
      entityType: "APARTMENT",
      entityName: `Excel içe aktarma (${createdCount} daire)`,
      metadata: {
        fileName: file.name,
        totalRows: rows.length,
        createdCount,
        skippedCount: skipped.length,
      },
    });

    return {
      success: true as const,
      createdCount,
      skipped: skipped.sort((a, b) => a.rowIndex - b.rowIndex),
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/ice-aktar/actions:importApartments") };
  }
}
