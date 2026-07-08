"use server";

import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

const ROLES = ["YONETICI", "FINANS", "SATIS"] as const;
const roleEnum = z.enum(ROLES);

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

const updateCompanySchema = z.object({
  companyId: z.string().min(1, "Şirket bulunamadı."),
  name: z.string().min(2, "Şirket adı en az 2 karakter olmalıdır."),
});

export async function updateCompanyAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidSecret(formData.get("secret"))) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = updateCompanySchema.safeParse({
    companyId: formData.get("companyId"),
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const company = await prisma.company.findUnique({
    where: { id: parsed.data.companyId },
  });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  await prisma.company.update({
    where: { id: parsed.data.companyId },
    data: { name: parsed.data.name },
  });

  return { success: true };
}

const userSchema = z
  .object({
    companyId: z.string().min(1, "Şirket seçin."),
    name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
    email: z.string().email("Geçerli bir e-posta adresi girin."),
    role: roleEnum,
    password: z.string().min(8, "Şifre en az 8 karakter olmalıdır."),
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Şifreler eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export async function createUserAction(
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
    role: formData.get("role"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const { companyId, name, email, role, password } = parsed.data;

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
    data: { companyId, name, email, passwordHash, role },
  });

  return { success: true };
}

const updateUserSchema = z.object({
  userId: z.string().min(1, "Kullanıcı bulunamadı."),
  role: roleEnum,
});

export async function updateUserAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidSecret(formData.get("secret"))) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = updateUserSchema.safeParse({
    userId: formData.get("userId"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const isActive = formData.get("isActive") === "on";

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user) {
    return { error: "Kullanıcı bulunamadı." };
  }

  await prisma.user.update({
    where: { id: parsed.data.userId },
    data: { role: parsed.data.role, isActive },
  });

  return { success: true };
}
