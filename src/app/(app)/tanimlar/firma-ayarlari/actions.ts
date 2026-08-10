"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import {
  companyCardSchema,
  companyBankAccountSchema,
  type CompanyCardValues,
  type CompanyBankAccountValues,
} from "./schema";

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

// Full Firma Kartı update: unvan (name), address, repeatable contact
// phones/emails (JSON arrays), and the set of sales-authority users (join table
// synced to the given ids). Every referenced user is re-verified against the
// caller's company before use.
export async function updateCompanyCard(input: CompanyCardValues) {
  try {
    const user = await requireFinans();
    const parsed = companyCardSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    const phones = (d.contactPhones ?? []).map((p) => p.trim()).filter(Boolean);
    const emails = (d.contactEmails ?? []).map((e) => e.trim()).filter(Boolean);
    const userIds = Array.from(new Set(d.salesContactUserIds ?? []));

    // Never trust ids from the client beyond existence + tenant checks.
    if (userIds.length > 0) {
      const validCount = await prisma.user.count({
        where: { id: { in: userIds }, companyId: user.companyId },
      });
      if (validCount !== userIds.length) {
        return { error: "Seçilen satış yetkililerinden bazıları bulunamadı." };
      }
    }

    const existing = await prisma.company.findUnique({
      where: { id: user.companyId },
      select: { name: true, address: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.company.update({
        where: { id: user.companyId },
        data: {
          name: d.name,
          address: d.address || null,
          contactPhones: phones,
          contactEmails: emails,
        },
      });
      // Sync the many-to-many set: clear then recreate for this company.
      await tx.companySalesContact.deleteMany({ where: { companyId: user.companyId } });
      if (userIds.length > 0) {
        await tx.companySalesContact.createMany({
          data: userIds.map((userId) => ({ companyId: user.companyId, userId })),
        });
      }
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
      entityName: d.name,
      oldValues: { name: existing?.name ?? null, address: existing?.address ?? null },
      newValues: {
        name: d.name,
        address: d.address || null,
        contactPhones: phones,
        contactEmails: emails,
        salesContactCount: userIds.length,
      },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Normalises an IBAN/SWIFT to uppercase, no internal whitespace.
function normalizeCode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export async function addCompanyBankAccount(input: CompanyBankAccountValues) {
  try {
    const user = await requireFinans();
    const parsed = companyBankAccountSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    // The currency must be a known catalog value (dropdown feeds active ones).
    const currency = await prisma.currencyOption.findUnique({
      where: { name: d.currency },
    });
    if (!currency) {
      return { error: "Geçersiz para birimi." };
    }

    const iban = normalizeCode(d.iban);
    if (!/^[A-Z0-9]{5,34}$/.test(iban)) {
      return { error: "Geçerli bir IBAN giriniz." };
    }
    const swift = d.swift ? normalizeCode(d.swift) : null;

    const last = await prisma.companyBankAccount.findFirst({
      where: { companyId: user.companyId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const created = await prisma.companyBankAccount.create({
      data: {
        companyId: user.companyId,
        currency: d.currency,
        bankNameBranch: d.bankNameBranch,
        iban,
        swift,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    revalidatePath("/tanimlar/firma-ayarlari");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COMPANY",
      entityId: user.companyId,
      entityName: d.bankNameBranch,
      metadata: { field: "bankAccountAdded", bankAccountId: created.id, currency: d.currency },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteCompanyBankAccount(id: string) {
  try {
    const user = await requireFinans();
    const existing = await prisma.companyBankAccount.findUnique({ where: { id } });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Banka hesabı bulunamadı." };
    }

    await prisma.companyBankAccount.delete({ where: { id } });

    revalidatePath("/tanimlar/firma-ayarlari");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COMPANY",
      entityId: user.companyId,
      entityName: existing.bankNameBranch,
      metadata: { field: "bankAccountRemoved", bankAccountId: id },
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
