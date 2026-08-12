"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { provisionCompanyCatalogs } from "@/lib/catalog-provisioning";

const setupSchema = z
  .object({
    companyName: z.string().min(2, "Şirket adı en az 2 karakter olmalıdır."),
    adminName: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
    adminEmail: z.string().email("Geçerli bir e-posta adresi girin."),
    password: z.string().min(8, "Şifre en az 8 karakter olmalıdır."),
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Şifreler eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export type SetupState = {
  error?: string;
  success?: boolean;
};

export async function createCompanyAndAdmin(
  _prevState: SetupState,
  formData: FormData
): Promise<SetupState> {
  const parsed = setupSchema.safeParse({
    companyName: formData.get("companyName"),
    adminName: formData.get("adminName"),
    adminEmail: formData.get("adminEmail"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const existingCompanyCount = await prisma.company.count();
  if (existingCompanyCount > 0) {
    return { error: "Kurulum zaten tamamlanmış." };
  }

  const { companyName, adminName, adminEmail, password } = parsed.data;

  const existingUser = await prisma.user.findUnique({
    where: { email: adminEmail },
  });
  if (existingUser) {
    return { error: "Bu e-posta adresi zaten kullanılıyor." };
  }

  const passwordHash = await bcrypt.hash(password, 10);

  await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: { name: companyName },
    });
    await tx.user.create({
      data: {
        companyId: company.id,
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: "YONETICI",
      },
    });
    // Provision the new company's default config catalogs (masraf kalemleri,
    // daire tipleri, cepheler, para birimleri) so its forms aren't empty.
    await provisionCompanyCatalogs(tx, company.id);
  });

  return { success: true };
}
