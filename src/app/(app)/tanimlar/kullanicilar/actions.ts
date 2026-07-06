"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import {
  createUserSchema,
  editUserSchema,
  type CreateUserValues,
  type EditUserValues,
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
    await prisma.user.create({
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
    return { success: true as const };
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

    const passwordHash = parsed.data.password
      ? await bcrypt.hash(parsed.data.password, 10)
      : undefined;

    await prisma.user.update({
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
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
