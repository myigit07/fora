"use server";

import { revalidatePath } from "next/cache";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { companyNameSchema, type CompanyNameValues } from "./schema";

const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
};
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export async function updateCompanyName(input: CompanyNameValues) {
  try {
    const user = await requireFinans();
    const parsed = companyNameSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    await prisma.company.update({
      where: { id: user.companyId },
      data: { name: parsed.data.name },
    });

    revalidatePath("/tanimlar/firma-ayarlari");
    revalidatePath("/musteri-fisi");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function uploadCompanyLogo(formData: FormData) {
  try {
    const user = await requireFinans();

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { error: "Dosya bulunamadı." };
    }
    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      return { error: "Sadece PNG veya JPEG dosyaları yüklenebilir." };
    }
    if (file.size > MAX_LOGO_BYTES) {
      return { error: "Logo dosyası 2 MB'den küçük olmalıdır." };
    }

    const dir = path.join(process.cwd(), "public", "uploads", "logos");
    await mkdir(dir, { recursive: true });

    const filename = `${user.companyId}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(path.join(dir, filename), buffer);

    const logoUrl = `/uploads/logos/${filename}`;
    await prisma.company.update({
      where: { id: user.companyId },
      data: { logoUrl },
    });

    revalidatePath("/tanimlar/firma-ayarlari");
    revalidatePath("/musteri-fisi");
    return { success: true as const, logoUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
