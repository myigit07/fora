"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import { uploadFile, deleteFile, deleteFileBestEffort } from "@/lib/storage";
import {
  apartmentSchema,
  bulkApartmentSchema,
  apartmentCardSchema,
  apartmentNoteSchema,
  type ApartmentFormValues,
  type BulkApartmentFormValues,
  type ApartmentCardFormValues,
  type ApartmentNoteValues,
} from "./schema";
import { UserError } from "@/lib/user-error";
import { actionErrorMessage } from "@/lib/action-error";

// Loads an apartment (with its project for tenant checks) and enforces tenant
// isolation — every action re-verifies the row belongs to the caller's company.
async function getOwnedApartment(id: string, companyId: string) {
  const apartment = await prisma.apartment.findUnique({
    where: { id },
    include: { project: true },
  });
  if (!apartment || apartment.project.companyId !== companyId) return null;
  return apartment;
}

async function assertProjectOwnership(projectId: string, companyId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project || project.companyId !== companyId) {
    throw new UserError("Proje bulunamadı.");
  }
}

// Creates a Daire from the "Yeni Daire Ekle" dialog. A "Daire planı" file is
// REQUIRED here (Step 4) — the requirement applies only to newly created records
// going forward, so editing/updating never re-checks it. The plan is uploaded to
// R2 first; a create failure (e.g. duplicate unitNo) best-effort deletes the
// just-uploaded object so no orphan is left behind. Takes FormData (not a JSON
// value) because it carries the file. NOTE: bulk creation (bulkCreateApartments)
// is intentionally exempt from the plan requirement — it seeds inventory in bulk
// and each unit's plan is attached later from its own Daire Kartı.
export async function createApartment(projectId: string, formData: FormData) {
  try {
    const user = await requirePermission("definitions.write");
    await assertProjectOwnership(projectId, user.companyId);

    const rawArea = formData.get("areaM2");
    const rawFloor = formData.get("floor");
    const rawListPrice = formData.get("listPriceEur");
    const parsed = apartmentSchema.safeParse({
      unitNo: String(formData.get("unitNo") ?? ""),
      floor: rawFloor === null || rawFloor === "" ? NaN : Number(rawFloor),
      type: String(formData.get("type") ?? ""),
      orientation: String(formData.get("orientation") ?? ""),
      areaM2: rawArea === null || rawArea === "" ? NaN : Number(rawArea),
      // Boş = fiyat yok (null); dolu değer sayıya çevrilip şemada doğrulanır.
      listPriceEur:
        rawListPrice === null || rawListPrice === "" ? undefined : Number(rawListPrice),
      status: String(formData.get("status") ?? ""),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const file = formData.get("plan");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Daire planı gereklidir." };
    }

    const existing = await prisma.apartment.findFirst({
      where: { projectId, unitNo: parsed.data.unitNo },
    });
    if (existing) {
      return { error: "Bu daire numarası bu projede zaten kullanılıyor." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadFile({
      bytes,
      declaredType: file.type,
      keyPrefix: "apartments/plans",
    });
    if (!uploaded.ok) {
      return { error: uploaded.error };
    }

    let created;
    try {
      created = await prisma.apartment.create({
        data: {
          projectId,
          unitNo: parsed.data.unitNo,
          floor: parsed.data.floor,
          type: parsed.data.type,
          orientation: parsed.data.orientation || null,
          areaM2: parsed.data.areaM2,
          listPrice: parsed.data.listPriceEur ?? null,
          // Yeni dairenin aktif satışı olamaz → "Satıldı" seçilemez (elle
          // işaretlenemez); güvenlik için MUSAIT'e indiriyoruz.
          status: parsed.data.status === "SATILDI" ? "MUSAIT" : parsed.data.status,
          planKey: uploaded.key,
        },
      });
    } catch (e) {
      // Roll back the orphaned plan object — best-effort, never masks the error.
      try {
        await deleteFile(uploaded.key);
      } catch {
        // ignore — orphaned object, not user-facing
      }
      throw e;
    }
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "APARTMENT",
      entityId: created.id,
      entityName: created.unitNo,
      newValues: toAuditJson(created),
    });

    return { success: true as const, id: created.id };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:createApartment") };
  }
}

export async function updateApartment(id: string, input: ApartmentFormValues) {
  try {
    const user = await requirePermission("definitions.write");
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

    // Durum invaryantı: "Satıldı" yalnız gerçek aktif satıştan gelir, elle
    // işaretlenemez. Aktif satışı olan daire SATILDI'da kilitli kalır (serbest
    // bırakma = sözleşme iptali); aktif satışı olmayana gelen stray SATILDI
    // girişi MUSAIT'e indirilir. Böylece stale/yanlış SATILDI verisi oluşamaz.
    const hasActiveSale =
      (await prisma.sale.count({
        where: { apartmentId: id, status: "AKTIF" },
      })) > 0;
    const statusToWrite = hasActiveSale
      ? "SATILDI"
      : parsed.data.status === "SATILDI"
        ? "MUSAIT"
        : parsed.data.status;

    const updated = await prisma.apartment.update({
      where: { id },
      data: {
        unitNo: parsed.data.unitNo,
        floor: parsed.data.floor,
        type: parsed.data.type,
        orientation: parsed.data.orientation || null,
        areaM2: parsed.data.areaM2,
        listPrice: parsed.data.listPriceEur ?? null,
        status: statusToWrite,
      },
    });
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "APARTMENT",
      entityId: id,
      entityName: updated.unitNo,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:updateApartment") };
  }
}

export async function deleteApartment(id: string) {
  try {
    const user = await requirePermission("definitions.delete");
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
    await deleteFileBestEffort(existing.planKey, "daire planı");
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "APARTMENT",
      entityId: id,
      entityName: existing.unitNo,
      oldValues: toAuditJson(existing),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:deleteApartment") };
  }
}

export async function bulkCreateApartments(
  projectId: string,
  input: BulkApartmentFormValues
) {
  try {
    const user = await requirePermission("definitions.import");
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

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "APARTMENT",
      entityName: `${unitNos.length} daire (${unitNos[0]}-${unitNos[unitNos.length - 1]})`,
      newValues: { floor, type, orientation: orientation || null, areaM2 },
      metadata: { count: unitNos.length, unitNos, bulk: true },
    });

    return { success: true as const, count: unitNos.length };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:bulkCreateApartments") };
  }
}

// Full Daire Kartı update (every editable field incl. the Step-4 extras). The
// list's quick inline edit (updateApartment) covers the core fields only — both
// coexist, mirroring updateProject vs updateProjectCard. Never re-checks the plan.
export async function updateApartmentCard(id: string, input: ApartmentCardFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const existing = await getOwnedApartment(id, user.companyId);
    if (!existing) {
      return { error: "Daire bulunamadı." };
    }

    const parsed = apartmentCardSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    if (d.unitNo !== existing.unitNo) {
      const dup = await prisma.apartment.findFirst({
        where: { projectId: existing.projectId, unitNo: d.unitNo },
      });
      if (dup) {
        return { error: "Bu daire numarası bu projede zaten kullanılıyor." };
      }
    }

    // Durum invaryantı (bkz. updateApartment): "Satıldı" yalnız aktif satıştan
    // gelir; aktif satışlı daire SATILDI'da kilitli, aktif satışsız stray SATILDI
    // MUSAIT'e indirilir.
    const hasActiveSale =
      (await prisma.sale.count({
        where: { apartmentId: id, status: "AKTIF" },
      })) > 0;
    const statusToWrite = hasActiveSale
      ? "SATILDI"
      : d.status === "SATILDI"
        ? "MUSAIT"
        : d.status;

    const updated = await prisma.apartment.update({
      where: { id },
      data: {
        unitNo: d.unitNo,
        floor: d.floor,
        type: d.type,
        orientation: d.orientation || null,
        areaM2: d.areaM2,
        netAreaM2: d.netAreaM2 ?? null,
        bathroomCount: d.bathroomCount ?? null,
        balconyCount: d.balconyCount ?? null,
        listPrice: d.listPriceEur ?? null,
        status: statusToWrite,
      },
    });
    revalidatePath("/tanimlar/daireler");
    revalidatePath(`/tanimlar/daireler/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "APARTMENT",
      entityId: id,
      entityName: updated.unitNo,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:updateApartmentCard") };
  }
}

// Uploads (or replaces) the Daire planı on the card. Standard 10 MB pdf/png/jpg
// limits. Best-effort cleanup of the previous object mirrors the customer files.
export async function uploadApartmentPlan(formData: FormData) {
  try {
    const user = await requirePermission("definitions.write");
    const id = String(formData.get("apartmentId") ?? "");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Dosya bulunamadı." };
    }

    const apartment = await getOwnedApartment(id, user.companyId);
    if (!apartment) {
      return { error: "Daire bulunamadı." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await uploadFile({
      bytes,
      declaredType: file.type,
      keyPrefix: `apartments/${id}/plan`,
    });
    if (!result.ok) {
      return { error: result.error };
    }

    const previousKey = apartment.planKey;
    await prisma.apartment.update({
      where: { id },
      data: { planKey: result.key },
    });

    if (previousKey) {
      try {
        await deleteFile(previousKey);
      } catch {
        // ignore — orphaned object, not a user-facing failure
      }
    }

    revalidatePath(`/tanimlar/daireler/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "APARTMENT",
      entityId: id,
      entityName: apartment.unitNo,
      metadata: { field: "plan" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:uploadApartmentPlan") };
  }
}

// Adds a new Daire note. History is append-only (see ApartmentNote): this never
// overwrites an earlier note, so the current note is the most recent row and
// every prior value stays queryable as history ("Daire Not Tarihçesi" modal).
export async function addApartmentNote(apartmentId: string, input: ApartmentNoteValues) {
  try {
    const user = await requirePermission("note.add");
    const parsed = apartmentNoteSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz not." };
    }
    const apartment = await getOwnedApartment(apartmentId, user.companyId);
    if (!apartment) {
      return { error: "Daire bulunamadı." };
    }

    await prisma.apartmentNote.create({
      data: {
        apartmentId,
        content: parsed.data.content.trim(),
        createdById: user.id,
        createdByName: user.name,
      },
    });

    revalidatePath(`/tanimlar/daireler/${apartmentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "APARTMENT",
      entityId: apartmentId,
      entityName: apartment.unitNo,
      metadata: { field: "note" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/daireler/actions:addApartmentNote") };
  }
}
