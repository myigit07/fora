"use server";

import { randomBytes, randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import { PASSIVE_USER_EMAIL_DOMAIN } from "@/lib/passive-user";
import {
  createUserSchema,
  editUserSchema,
  quickSalesManagerSchema,
  type CreateUserValues,
  type EditUserValues,
  type QuickSalesManagerValues,
} from "./schema";

export async function createUser(input: CreateUserValues) {
  try {
    const user = await requireFinans();
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
    });
    if (existing) {
      return { error: "Bu e-posta adresi zaten kullanılıyor." };
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await prisma.user.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        isActive: parsed.data.isActive,
        passwordHash,
      },
    });
    revalidatePath("/tanimlar/kullanicilar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: created.id,
      entityName: `${created.name} (${created.email})`,
      // passwordHash is intentionally never included in audit log values.
      newValues: { name: created.name, email: created.email, role: created.role, isActive: created.isActive },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Satış formundaki "Yeni Satış Temsilcisi Ekle" için: sadece isimle, giriş
// yapamayan pasif bir kullanıcı kaydı oluşturur. E-posta yer tutucudur ve
// şifre rastgele üretildiği için bilinemez; admin daha sonra Tanımlar >
// Kullanıcılar'dan gerçek e-posta/şifre vererek hesabı aktifleştirebilir.
export async function createQuickSalesManager(input: QuickSalesManagerValues) {
  try {
    const user = await requireFinans();
    const parsed = quickSalesManagerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const email = `sorumlu-${randomUUID()}@${PASSIVE_USER_EMAIL_DOMAIN}`;
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    const created = await prisma.user.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        email,
        role: "SATIS",
        isActive: true,
        passwordHash,
      },
    });
    revalidatePath("/tanimlar/kullanicilar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: created.id,
      entityName: `${created.name} (hızlı kayıt — giriş yapamaz)`,
      newValues: { name: created.name, role: created.role, isActive: created.isActive },
    });

    return { success: true as const, user: { id: created.id, name: created.name } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateUser(id: string, input: EditUserValues) {
  try {
    const currentUser = await requireFinans();
    const parsed = editUserSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing || existing.companyId !== currentUser.companyId) {
      return { error: "Kullanıcı bulunamadı." };
    }

    if (existing.id === currentUser.id && !parsed.data.isActive) {
      return { error: "Kendi hesabınızı pasif hale getiremezsiniz." };
    }

    if (parsed.data.email !== existing.email) {
      const emailTaken = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });
      if (emailTaken) {
        return { error: "Bu e-posta adresi zaten kullanılıyor." };
      }
    }

    const passwordChanged = !!parsed.data.password;
    const passwordHash = passwordChanged
      ? await bcrypt.hash(parsed.data.password!, 10)
      : undefined;

    const updated = await prisma.user.update({
      where: { id },
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        isActive: parsed.data.isActive,
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    revalidatePath("/tanimlar/kullanicilar");

    const entityName = `${updated.name} (${updated.email})`;
    const wasDeactivated = existing.isActive && !updated.isActive;

    await createAuditLog({
      companyId: currentUser.companyId,
      userId: currentUser.id,
      userEmail: currentUser.email,
      userRole: currentUser.role,
      action: wasDeactivated ? "USER_DEACTIVATED" : "UPDATE",
      entityType: "USER",
      entityId: id,
      entityName,
      // passwordHash is intentionally never included in audit log values.
      oldValues: { name: existing.name, email: existing.email, role: existing.role, isActive: existing.isActive },
      newValues: { name: updated.name, email: updated.email, role: updated.role, isActive: updated.isActive },
    });

    if (passwordChanged) {
      await createAuditLog({
        companyId: currentUser.companyId,
        userId: currentUser.id,
        userEmail: currentUser.email,
        userRole: currentUser.role,
        action: "PASSWORD_CHANGED",
        entityType: "USER",
        entityId: id,
        entityName,
      });
    }

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
