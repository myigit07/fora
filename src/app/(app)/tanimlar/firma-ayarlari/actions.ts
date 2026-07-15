"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import { companyNameSchema, type CompanyNameValues } from "./schema";

const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
};
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

// The browser-supplied file.type is trivially spoofable (it's just the
// multipart part's declared content-type) — verify the actual bytes match
// before trusting it, the same principle as the .xlsx signature check in
// ice-aktar/actions.ts. This data URI is later decoded server-side by
// @react-pdf/renderer on every Müşteri Fişi PDF download.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function hasImageSignature(buffer: Buffer, mimeType: string): boolean {
  const signature = mimeType === "image/png" ? PNG_SIGNATURE : JPEG_SIGNATURE;
  if (buffer.length < signature.length) return false;
  return signature.every((byte, i) => buffer[i] === byte);
}

export async function updateCompanyName(input: CompanyNameValues) {
  try {
    const user = await requireFinans();
    const parsed = companyNameSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.company.findUnique({
      where: { id: user.companyId },
      select: { name: true },
    });

    await prisma.company.update({
      where: { id: user.companyId },
      data: { name: parsed.data.name },
    });

    revalidatePath("/tanimlar/firma-ayarlari");
    revalidatePath("/musteri-fisi");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COMPANY",
      entityId: user.companyId,
      entityName: parsed.data.name,
      oldValues: { name: existing?.name ?? null },
      newValues: { name: parsed.data.name },
    });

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
    if (!hasImageSignature(buffer, file.type)) {
      return { error: "Dosya içeriği belirtilen görsel türüyle eşleşmiyor." };
    }
    const logoUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
    await prisma.company.update({
      where: { id: user.companyId },
      data: { logoUrl },
    });

    revalidatePath("/tanimlar/firma-ayarlari");
    revalidatePath("/musteri-fisi");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "LOGO_UPLOADED",
      entityType: "COMPANY",
      entityId: user.companyId,
      metadata: { fileSizeBytes: buffer.length, mimeType: file.type },
    });

    return { success: true as const, logoUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
