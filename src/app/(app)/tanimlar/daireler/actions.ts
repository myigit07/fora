"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import {
  apartmentSchema,
  bulkApartmentSchema,
  type ApartmentFormValues,
  type BulkApartmentFormValues,
} from "./schema";

async function assertProjectOwnership(projectId: string, companyId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project || project.companyId !== companyId) {
    throw new Error("Proje bulunamadı.");
  }
}

export async function createApartment(
  projectId: string,
  input: ApartmentFormValues
) {
  try {
    const user = await requireFinans();
    await assertProjectOwnership(projectId, user.companyId);
    const parsed = apartmentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.apartment.findFirst({
      where: { projectId, unitNo: parsed.data.unitNo },
    });
    if (existing) {
      return { error: "Bu daire numarası bu projede zaten kullanılıyor." };
    }

    await prisma.apartment.create({
      data: {
        projectId,
        unitNo: parsed.data.unitNo,
        floor: parsed.data.floor,
        type: parsed.data.type,
        orientation: parsed.data.orientation || null,
        areaM2: parsed.data.areaM2,
        status: parsed.data.status,
      },
    });
    revalidatePath("/tanimlar/daireler");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateApartment(id: string, input: ApartmentFormValues) {
  try {
    const user = await requireFinans();
    const existing = await prisma.apartment.findUnique({
      where: { id },
      include: { project: true },
    });
    if (!existing || existing.project.companyId !== user.companyId) {
      return { error: "Daire bulunamadı." };
    }

    const parsed = apartmentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    if (parsed.data.unitNo !== existing.unitNo) {
      const dup = await prisma.apartment.findFirst({
        where: { projectId: existing.projectId, unitNo: parsed.data.unitNo },
      });
      if (dup) {
        return { error: "Bu daire numarası bu projede zaten kullanılıyor." };
      }
    }

    await prisma.apartment.update({
      where: { id },
      data: {
        unitNo: parsed.data.unitNo,
        floor: parsed.data.floor,
        type: parsed.data.type,
        orientation: parsed.data.orientation || null,
        areaM2: parsed.data.areaM2,
        status: parsed.data.status,
      },
    });
    revalidatePath("/tanimlar/daireler");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteApartment(id: string) {
  try {
    const user = await requireFinans();
    const existing = await prisma.apartment.findUnique({
      where: { id },
      include: { project: true, _count: { select: { sales: true } } },
    });
    if (!existing || existing.project.companyId !== user.companyId) {
      return { error: "Daire bulunamadı." };
    }
    if (existing._count.sales > 0) {
      return { error: "Bu daireye ait satış kayıtları olduğu için silinemez." };
    }

    await prisma.apartment.delete({ where: { id } });
    revalidatePath("/tanimlar/daireler");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function bulkCreateApartments(
  projectId: string,
  input: BulkApartmentFormValues
) {
  try {
    const user = await requireFinans();
    await assertProjectOwnership(projectId, user.companyId);
    const parsed = bulkApartmentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const { prefix, startNo, endNo, floor, type, orientation, areaM2 } =
      parsed.data;
    if (startNo > endNo) {
      return { error: "Başlangıç numarası bitiş numarasından büyük olamaz." };
    }
    if (endNo - startNo > 200) {
      return { error: "Tek seferde en fazla 200 daire eklenebilir." };
    }

    const unitNos = Array.from(
      { length: endNo - startNo + 1 },
      (_, i) => `${prefix ?? ""}${startNo + i}`
    );

    const existing = await prisma.apartment.findMany({
      where: { projectId, unitNo: { in: unitNos } },
      select: { unitNo: true },
    });
    if (existing.length > 0) {
      return {
        error: `Şu daire numaraları zaten mevcut: ${existing
          .map((e) => e.unitNo)
          .join(", ")}`,
      };
    }

    await prisma.apartment.createMany({
      data: unitNos.map((unitNo) => ({
        projectId,
        unitNo,
        floor,
        type,
        orientation: orientation || null,
        areaM2,
        status: "MUSAIT" as const,
      })),
    });
    revalidatePath("/tanimlar/daireler");
    return { success: true as const, count: unitNos.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
