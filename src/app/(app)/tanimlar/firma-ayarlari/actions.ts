"use server";

import { revalidatePath } from "next/cache";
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

    // Stored as a data URI directly on the row rather than written to disk —
    // Railway's filesystem is ephemeral per-deploy, so a file written to
    // public/uploads at runtime disappears on the next deploy/restart while
    // the DB (which is on a persistent volume) still points at it, leaving a
    // broken image. The DB is the only storage guaranteed to persist here.
    const buffer = Buffer.from(await file.arrayBuffer());
    const logoUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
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
