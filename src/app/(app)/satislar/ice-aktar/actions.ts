"use server";

import { revalidatePath } from "next/cache";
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
  MAX_IMPORT_INSTALLMENT_ROWS,
  MAX_IMPORT_ROWS,
  SATISLAR_SHEET,
  TAKSITLER_SHEET,
} from "@/lib/excel/sale-import-columns";
import { validateImportRows } from "./import-parser";
import { readXlsxSheetsSafely } from "@/lib/excel/safe-xlsx";
import { UserError } from "@/lib/user-error";
import { actionErrorMessage } from "@/lib/action-error";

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

    // ZIP signature + decompressed-size cap + per-sheet row caps + isolated,
    // time-boxed parsing all live in readXlsxSheetsSafely (src/lib/excel/safe-xlsx.ts).
    const parsed = await readXlsxSheetsSafely(await file.arrayBuffer(), [
      { name: SATISLAR_SHEET, maxRows: MAX_IMPORT_ROWS },
      { name: TAKSITLER_SHEET, maxRows: MAX_IMPORT_INSTALLMENT_ROWS },
    ]);
    if (!parsed.ok) return { error: parsed.error };
    const saleRawRows = parsed.sheets[SATISLAR_SHEET];
    if (!saleRawRows) {
      return { error: `"${SATISLAR_SHEET}" sayfası bulunamadı.` };
    }
    const installmentRawRows = parsed.sheets[TAKSITLER_SHEET] ?? [];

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
            throw new UserError("Daire artık müsait değil.");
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
          errors: [activeSaleConflictMessage(e) ?? (actionErrorMessage(e, "satislar/ice-aktar/actions:importSales"))],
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
    return { error: actionErrorMessage(e, "satislar/ice-aktar/actions:importSales") };
  }
}
