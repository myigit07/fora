"use server";

import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { SATISLAR_SHEET, TAKSITLER_SHEET } from "@/lib/excel/sale-import-columns";
import { validateImportRows } from "./import-parser";

export async function importSales(formData: FormData) {
  try {
    const user = await requireFinans();

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { error: "Dosya bulunamadı." };
    }

    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: "array", cellDates: true });

    const salesSheet = wb.Sheets[SATISLAR_SHEET];
    const installmentsSheet = wb.Sheets[TAKSITLER_SHEET];
    if (!salesSheet) {
      return { error: `"${SATISLAR_SHEET}" sayfası bulunamadı.` };
    }

    const saleRawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(salesSheet, {
      defval: null,
    });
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
          apartments: { select: { id: true, unitNo: true, status: true } },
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
        apartments: p.apartments,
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

          await tx.sale.create({
            data: {
              companyId: user.companyId,
              projectId: row.projectId!,
              apartmentId: row.apartmentId!,
              customerId: customer.id,
              agentId: row.agentId || null,
              contractDate: row.contractDate!,
              listPriceEur: row.listPriceEur!,
              companyDiscountEur: row.companyDiscountEur!,
              agentCommissionDiscountEur: row.agentCommissionDiscountEur!,
              salePriceEur: row.salePriceEur!,
              commissionRate: row.agentId ? (row.commissionRatePercent ?? 0) / 100 : 0,
              commissionAmountEur: row.commissionAmountEur!,
              basePriceEur: row.basePriceEur!,
              extraWorksAmountEur: row.extraWorksAmountEur!,
              notes: row.notes || null,
              createdById: user.id,
              installments: {
                create: (row.installments ?? []).map((inst) => ({
                  installmentNo: inst.installmentNo,
                  dueDate: inst.dueDate,
                  amountEur: inst.amountEur,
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
          errors: [e instanceof Error ? e.message : "Bilinmeyen hata."],
        });
      }
    }

    if (createdCount > 0) {
      revalidatePath("/satislar");
      revalidatePath("/tanimlar/daireler");
    }

    return {
      success: true as const,
      createdCount,
      skipped: skipped.sort((a, b) => a.rowIndex - b.rowIndex),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
