"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import { projectSchema, type ProjectFormValues } from "./schema";

export async function createProject(input: ProjectFormValues) {
  try {
    const user = await requireFinans();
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

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateProject(id: string, input: ProjectFormValues) {
  try {
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteProject(id: string) {
  try {
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
