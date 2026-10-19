"use server";

import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit-log";
import { reserveContractNumber } from "@/lib/contract/contract-number";
import {
  ActiveSaleConflictError,
  activeSaleConflictMessage,
  lockApartmentsForActiveSale,
} from "@/lib/contract/apartment-availability";
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  SATISLAR_SHEET,
  TAKSITLER_SHEET,
} from "@/lib/excel/sale-import-columns";
import { validateImportRows } from "./import-parser";

// .xlsx is a zip archive — every real one starts with the ZIP local file
// header signature "PK\x03\x04". Rejecting anything else before it reaches
// XLSX.read() blocks disguised/malformed files from being parsed at all.
const XLSX_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

function hasXlsxSignature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < XLSX_SIGNATURE.length) return false;
  const header = new Uint8Array(buffer, 0, XLSX_SIGNATURE.length);
  return XLSX_SIGNATURE.every((byte, i) => header[i] === byte);
}

const XLSX_PARSE_TIMEOUT_MS = 15_000;

// XLSX.read() is synchronous/CPU-bound, so Node's single-threaded event loop
// can't preempt it mid-parse — this timeout can't kill in-flight work, but it
// bounds how long a caller waits and turns a pathological parse (the known
// SheetJS ReDoS class of issue) into a clear error instead of a silent hang.
// The size cap and signature check above are the primary defenses; this is a
// second layer on top of them.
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

export async function importSales(formData: FormData) {
  try {
    const user = await requirePermission("sale.import");

    checkRateLimit(`import-sales:${user.id}`, { max: 5, windowMs: 10 * 60 * 1000 });

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { error: "Dosya bulunamadı." };
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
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

    const salesSheet = wb.Sheets[SATISLAR_SHEET];
    const installmentsSheet = wb.Sheets[TAKSITLER_SHEET];
    if (!salesSheet) {
      return { error: `"${SATISLAR_SHEET}" sayfası bulunamadı.` };
    }

    const saleRawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(salesSheet, {
      defval: null,
    });
    if (saleRawRows.length > MAX_IMPORT_ROWS) {
      return { error: `Tek seferde en fazla ${MAX_IMPORT_ROWS} satır içe aktarılabilir.` };
    }

    const installmentRawRows = installmentsSheet
      ? XLSX.utils.sheet_to_json<Record<string, unknown>>(installmentsSheet, {
          defval: null,
        })
      : [];

    const [projects, agents] = await Promise.all([
      prisma.project.findMany({
        where: { companyId: user.companyId },
        select: {
          id: true,
          name: true,
          apartments: { select: { id: true, unitNo: true, status: true, listPrice: true } },
        },
      }),
      prisma.agent.findMany({
        where: { companyId: user.companyId },
        select: { id: true, name: true },
      }),
    ]);

    const { rows } = validateImportRows(saleRawRows, installmentRawRows, {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        apartments: p.apartments.map((a) => ({
          ...a,
          listPriceEur: a.listPrice == null ? null : Number(a.listPrice),
        })),
      })),
      agents,
    });

    const skipped: { rowIndex: number; errors: string[] }[] = rows
      .filter((r) => r.errors.length > 0)
      .map((r) => ({ rowIndex: r.rowIndex, errors: r.errors }));

    let createdCount = 0;

    for (const row of rows) {
      if (row.errors.length > 0) continue;
      try {
        await prisma.$transaction(async (tx) => {
          const taken = await lockApartmentsForActiveSale(tx, [row.apartmentId!]);
          if (taken) throw new ActiveSaleConflictError(taken);

          const apartment = await tx.apartment.findUnique({
            where: { id: row.apartmentId! },
          });
          if (!apartment || apartment.status !== "MUSAIT") {
            throw new Error("Daire artık müsait değil.");
          }

          const customer = await tx.customer.create({
            data: {
              companyId: user.companyId,
              name: row.customerName!,
              nationality: row.customerNationality || null,
            },
          });

          // Wrap the imported sale in a single-line Contract (no sale is ever left
          // contractId=null) + its contract-level buyer (ContractCustomer). v2: the
          // buyer list is contract-level only.
          const { contractNumber } = await reserveContractNumber(
            tx,
            user.companyId,
            row.contractDate!
          );
          const contract = await tx.contract.create({
            data: {
              companyId: user.companyId,
              contractNumber,
              contractDate: row.contractDate!,
              paymentEntryMode: "DAIRE_BAZLI",
              // Tek alıcı → mülkiyet payı 100.
              customers: { create: { customerId: customer.id, sortOrder: 0, ownershipPercent: 100 } },
            },
          });

          await tx.sale.create({
            data: {
              companyId: user.companyId,
              contractId: contract.id,
              projectId: row.projectId!,
              apartmentId: row.apartmentId!,
              agentId: row.agentId || null,
              contractDate: row.contractDate!,
              listPriceGross: row.listPriceGrossEur!,
              listPriceGrossManual: row.listPriceGrossManual!,
              listPriceNet: row.listPriceNetEur!,
              listPriceNetManual: row.listPriceNetManual!,
              salePrice: row.salePriceEur!,
              commissionAmount: row.commissionAmountEur!,
              commissionSource: "MANUAL",
              extraWorksAmount: row.extraWorksAmountEur!,
              notes: row.notes || null,
              createdById: user.id,
              installments: {
                create: (row.installments ?? []).map((inst) => ({
                  installmentNo: inst.installmentNo,
                  dueDate: inst.dueDate,
                  amount: inst.amountEur,
                })),
              },
            },
          });

          await tx.apartment.update({
            where: { id: row.apartmentId! },
            data: { status: "SATILDI" },
          });
        });
        createdCount++;
      } catch (e) {
        skipped.push({
          rowIndex: row.rowIndex,
          errors: [activeSaleConflictMessage(e) ?? (e instanceof Error ? e.message : "Bilinmeyen hata.")],
        });
      }
    }

    if (createdCount > 0) {
      revalidatePath("/satislar");
      revalidatePath("/tanimlar/daireler");
    }

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "IMPORT",
      entityType: "SALE",
      entityName: `Excel içe aktarma (${createdCount} satış)`,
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
