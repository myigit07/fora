"use server";

import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit-log";
import {
  DAIRELER_SHEET,
  MAX_APARTMENT_IMPORT_FILE_BYTES,
  MAX_APARTMENT_IMPORT_ROWS,
} from "@/lib/excel/apartment-import-columns";
import { validateApartmentRows } from "./import-parser";

// .xlsx = zip → "PK\x03\x04" imzasıyla başlar (bkz. satış içe aktarma).
const XLSX_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

function hasXlsxSignature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < XLSX_SIGNATURE.length) return false;
  const header = new Uint8Array(buffer, 0, XLSX_SIGNATURE.length);
  return XLSX_SIGNATURE.every((byte, i) => header[i] === byte);
}

const XLSX_PARSE_TIMEOUT_MS = 15_000;

function parseWorkbookWithTimeout(buffer: ArrayBuffer): Promise<XLSX.WorkBook> {
  return Promise.race([
    Promise.resolve().then(() => XLSX.read(buffer, { type: "array", cellDates: true })),
    new Promise<XLSX.WorkBook>((_, reject) =>
      setTimeout(
        () => reject(new Error("Dosya işlenirken zaman aşımına uğradı.")),
        XLSX_PARSE_TIMEOUT_MS
      )
    ),
  ]);
}

export async function importApartments(formData: FormData) {
  try {
    // requireFinans() YONETICI/SATIS için throw eder — içe aktarma FINANS-only.
    const user = await requireFinans();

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

    const buffer = await file.arrayBuffer();
    if (!hasXlsxSignature(buffer)) {
      return { error: "Geçersiz dosya formatı. Lütfen geçerli bir .xlsx dosyası yükleyin." };
    }

    let wb: XLSX.WorkBook;
    try {
      wb = await parseWorkbookWithTimeout(buffer);
    } catch {
      return { error: "Dosya okunamadı. Lütfen geçerli bir .xlsx dosyası yükleyin." };
    }

    const sheet = wb.Sheets[DAIRELER_SHEET];
    if (!sheet) {
      return { error: `"${DAIRELER_SHEET}" sayfası bulunamadı.` };
    }

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: null,
    });
    if (rawRows.length > MAX_APARTMENT_IMPORT_ROWS) {
      return { error: `Tek seferde en fazla ${MAX_APARTMENT_IMPORT_ROWS} satır içe aktarılabilir.` };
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
            listPriceEur: row.listPriceEur ?? null,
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
