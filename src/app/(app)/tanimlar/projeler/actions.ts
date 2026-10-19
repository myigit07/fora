"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import {
  projectSchema,
  projectCardSchema,
  type ProjectFormValues,
  type ProjectCardFormValues,
} from "./schema";
import { parseSiteFeatures } from "./site-features";
import { parseStoreFeatures } from "./store-features";
import { actionErrorMessage } from "@/lib/action-error";

export async function createProject(input: ProjectFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const parsed = projectSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const created = await prisma.project.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        description: parsed.data.description || null,
      },
    });
    revalidatePath("/tanimlar/projeler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "PROJECT",
      entityId: created.id,
      entityName: created.name,
      newValues: toAuditJson(created),
    });

    return { success: true as const, id: created.id };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/projeler/actions:createProject") };
  }
}

// Quick inline edit from the list (name + description only). The full Proje
// Kartı (updateProjectCard) is where every other field is edited — both coexist.
export async function updateProject(id: string, input: ProjectFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const parsed = projectSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Proje bulunamadı." };
    }

    const updated = await prisma.project.update({
      where: { id },
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
      },
    });
    revalidatePath("/tanimlar/projeler");
    revalidatePath(`/tanimlar/projeler/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "PROJECT",
      entityId: id,
      entityName: updated.name,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/projeler/actions:updateProject") };
  }
}

export async function updateProjectCard(id: string, input: ProjectCardFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const parsed = projectCardSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Proje bulunamadı." };
    }

    const d = parsed.data;
    const updated = await prisma.project.update({
      where: { id },
      data: {
        name: d.name,
        description: d.description || null,
        province: d.province || null,
        district: d.district || null,
        neighborhood: d.neighborhood || null,
        ada: d.ada || null,
        parsel: d.parsel || null,
        address: d.address || null,
        landAreaM2: d.landAreaM2 ?? null,
        projectType: d.projectType || null,
        blockCount: d.blockCount ?? null,
        plannedCompletionDate: d.plannedCompletionDate ?? null,
        completionPercent: d.completionPercent,
        constructionStatus: d.constructionStatus || null,
        // Dedupe/trim; names are stored as-is (no fixed-list restriction) so
        // company-added SiteFeatureOption names survive.
        siteFeatures: parseSiteFeatures(d.siteFeatures ?? []),
        // Same for Dükkan özellikleri (StoreFeatureOption names).
        storeFeatures: parseStoreFeatures(d.storeFeatures ?? []),
      },
    });

    revalidatePath("/tanimlar/projeler");
    revalidatePath(`/tanimlar/projeler/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "PROJECT",
      entityId: id,
      entityName: updated.name,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/projeler/actions:updateProjectCard") };
  }
}

export async function deleteProject(id: string) {
  try {
    const user = await requirePermission("definitions.delete");
    const existing = await prisma.project.findUnique({
      where: { id },
      include: { _count: { select: { apartments: true } } },
    });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Proje bulunamadı." };
    }
    if (existing._count.apartments > 0) {
      return {
        error:
          "Bu projede daireler bulunduğu için silinemez. Önce daireleri silin.",
      };
    }

    await prisma.project.delete({ where: { id } });
    revalidatePath("/tanimlar/projeler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "PROJECT",
      entityId: id,
      entityName: existing.name,
      oldValues: toAuditJson(existing),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/projeler/actions:deleteProject") };
  }
}
