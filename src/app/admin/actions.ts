"use server";

import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

function isValidSecret(secret: FormDataEntryValue | null) {
  const expected = process.env.ADMIN_SECRET;
  if (!expected || typeof secret !== "string" || secret.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(secret), Buffer.from(expected));
}

export type AdminActionState = {
  error?: string;
  success?: boolean;
};

const companySchema = z.object({
  name: z.string().min(2, "Şirket adı en az 2 karakter olmalıdır."),
});

export async function createCompanyAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidSecret(formData.get("secret"))) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = companySchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  await prisma.company.create({ data: { name: parsed.data.name } });

  return { success: true };
}

const userSchema = z
  .object({
    companyId: z.string().min(1, "Şirket seçin."),
    name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
    email: z.string().email("Geçerli bir e-posta adresi girin."),
    password: z.string().min(8, "Şifre en az 8 karakter olmalıdır."),
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Şifreler eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export async function createYoneticiAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidSecret(formData.get("secret"))) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = userSchema.safeParse({
    companyId: formData.get("companyId"),
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const { companyId, name, email, password } = parsed.data;

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    return { error: "Bu e-posta adresi zaten kullanılıyor." };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: {
      companyId,
      name,
      email,
      passwordHash,
      role: "YONETICI",
    },
  });

  return { success: true };
}
