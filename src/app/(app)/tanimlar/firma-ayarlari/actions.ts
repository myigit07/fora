"use server";

import { revalidatePath } from "next/cache";
import PizZip from "pizzip";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import {
  uploadFile,
  DOCX_ONLY_TYPES,
  MAX_DOCX_SIZE_BYTES,
} from "@/lib/storage";
import { companyCardSchema, parseStringArray, type CompanyCardValues } from "./schema";
import { normalizePhoneInput } from "@/lib/phone-validation";
import { parseContractLanguage } from "@/lib/contract/language";
import {
  companyBankAccountSchema,
  normalizeBankCode,
  type CompanyBankAccountValues,
} from "@/lib/bank-account-schema";
import { imageSizeError, LOGO_UPLOAD_LIMITS } from "@/lib/image-size";
import { reencodeLogo } from "@/lib/logo-reencode";
import { actionErrorMessage } from "@/lib/action-error";
import { docxZipError } from "@/lib/zip-safety";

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
    const user = await requirePermission("company.edit");
    const parsed = companyCardSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    const inputPhones = (d.contactPhones ?? []).map((p) => p.trim()).filter(Boolean);
    const emails = (d.contactEmails ?? []).map((e) => e.trim()).filter(Boolean);
    const userIds = Array.from(new Set(d.salesContactUserIds ?? []));

    // Never trust ids from the client beyond existence + tenant checks.
    if (userIds.length > 0) {
      const validCount = await prisma.user.count({
        where: { id: { in: userIds }, companyId: user.companyId },
      });
      if (validCount !== userIds.length) {
        return { error: "Seçilen firma yetkililerinden bazıları bulunamadı." };
      }
    }

    const existing = await prisma.company.findUnique({
      where: { id: user.companyId },
      select: { name: true, address: true, contactPhones: true },
    });

    // Firma telefonları: ülke kodu zorunlu. Kayıtlı listede aynen bulunan
    // (değiştirilmemiş) numara doğrulanmadan korunur; yeni/değişen numara
    // doğrulanıp uluslararası biçimde saklanır.
    const storedPhones = new Set(parseStringArray(existing?.contactPhones).map((p) => p.trim()));
    const phones: string[] = [];
    for (const [i, raw] of inputPhones.entries()) {
      if (storedPhones.has(raw)) {
        phones.push(raw);
        continue;
      }
      const phone = normalizePhoneInput(raw, "COUNTRY_CODE_REQUIRED", `İletişim No ${i + 1}`);
      if (!phone.ok) return { error: phone.error };
      if (phone.value) phones.push(phone.value);
    }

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
    return { error: actionErrorMessage(e, "tanimlar/firma-ayarlari/actions:updateCompanyCard") };
  }
}

export async function addCompanyBankAccount(input: CompanyBankAccountValues) {
  try {
    const user = await requirePermission("company.edit");
    const parsed = companyBankAccountSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    // The currency must be a known catalog value for THIS company (dropdown
    // feeds the company's active ones).
    const currency = await prisma.currencyOption.findUnique({
      where: { companyId_name: { companyId: user.companyId, name: d.currency } },
    });
    if (!currency) {
      return { error: "Geçersiz para birimi." };
    }

    const iban = normalizeBankCode(d.iban);
    if (!/^[A-Z0-9]{5,34}$/.test(iban)) {
      return { error: "Geçerli bir IBAN giriniz." };
    }
    const swift = d.swift ? normalizeBankCode(d.swift) : null;

    const last = await prisma.companyBankAccount.findFirst({
      where: { companyId: user.companyId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const created = await prisma.companyBankAccount.create({
      data: {
        companyId: user.companyId,
        currency: d.currency,
        // The legacy combined `bankNameBranch` is intentionally left null on new
        // rows; the 6 separated fields below are the source of truth going forward.
        bankName: d.bankName,
        branchName: d.branchName || null,
        accountName: d.accountName || null,
        bankAddress: d.bankAddress || null,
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
      entityName: d.bankName,
      metadata: { field: "bankAccountAdded", bankAccountId: created.id, currency: d.currency },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/firma-ayarlari/actions:addCompanyBankAccount") };
  }
}

export async function deleteCompanyBankAccount(id: string) {
  try {
    const user = await requirePermission("company.edit");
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
      entityName: existing.bankName ?? existing.bankNameBranch ?? existing.iban,
      metadata: { field: "bankAccountRemoved", bankAccountId: id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/firma-ayarlari/actions:deleteCompanyBankAccount") };
  }
}

export async function uploadCompanyLogo(formData: FormData) {
  try {
    const user = await requirePermission("company.edit");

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
    // Declared dimensions are checked from the header BEFORE any decode, then the
    // image is re-encoded server-side; only the re-encoded bytes are stored.
    const sizeError = imageSizeError(buffer, LOGO_UPLOAD_LIMITS, "Logo");
    if (sizeError) return { error: sizeError };
    const mime = file.type as "image/png" | "image/jpeg";
    const reencoded = await reencodeLogo(buffer, mime);
    if (!reencoded.ok) return { error: reencoded.error };
    const logoUrl = `data:${mime};base64,${reencoded.data.toString("base64")}`;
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
      metadata: { fileSizeBytes: buffer.length, storedBytes: reencoded.data.length, mimeType: file.type },
    });

    return { success: true as const, logoUrl };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/firma-ayarlari/actions:uploadCompanyLogo") };
  }
}

// A .docx is a ZIP whose main part is word/document.xml. The magic-byte gate in
// storage/validation.ts only proves the file is a ZIP; this structural check
// confirms it is actually a Word document (and not another OOXML/zip file)
// before we trust it as a contract template. Uses the same pizzip that Phase 2
// will use to fill the template, so no extra dependency.
function isValidDocx(bytes: Uint8Array): boolean {
  try {
    const zip = new PizZip(bytes);
    return zip.file("word/document.xml") !== null;
  } catch {
    return false;
  }
}

// Uploads (or replaces) the company's Word (.docx) contract template. Only one
// template is active per company: this deactivates the previous active row(s)
// and creates a new active one in a single transaction. Old rows and their R2
// objects are intentionally retained (history), never hard-deleted.
export async function uploadContractTemplate(formData: FormData) {
  try {
    const user = await requirePermission("company.edit");

    // TEKLI (single-sale) vs TOPLU (multi-apartment bundle) × Sözleşme dili
    // (TR / TR_RU / TR_EN) — a company keeps one active template PER (type,
    // language) slot. Default to TEKLI so an older caller that omits the field
    // keeps the pre-existing single-template behavior; the language is required.
    const rawType = formData.get("type");
    const templateType = rawType === "TOPLU" ? "TOPLU" : "TEKLI";
    const language = parseContractLanguage(formData.get("language"));
    if (!language) {
      return { error: "Şablon dili seçilmedi." };
    }

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Dosya bulunamadı." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());

    // Zip-bomb guard (real inflated size + entry count) BEFORE pizzip touches it,
    // then the structural check — both before the R2 upload.
    const zipError = docxZipError(bytes);
    if (zipError) {
      return { error: zipError };
    }
    if (!isValidDocx(bytes)) {
      return { error: "Geçerli bir Word (.docx) şablonu yükleyin." };
    }

    // declaredType is intentionally omitted: the magic-byte + structural checks
    // are a stronger gate and some browsers report .docx as octet-stream.
    const result = await uploadFile({
      bytes,
      keyPrefix: `companies/${user.companyId}/contract-templates`,
      constraints: { maxBytes: MAX_DOCX_SIZE_BYTES, allowedTypes: DOCX_ONLY_TYPES },
    });
    if (!result.ok) {
      return { error: result.error };
    }

    const originalFileName = (file.name || "sablon.docx").slice(0, 255);

    const created = await prisma.$transaction(async (tx) => {
      // Deactivate only the SAME slot's (type + language) active template — every
      // other slot's active template stays untouched (all six coexist).
      await tx.contractTemplate.updateMany({
        where: { companyId: user.companyId, type: templateType, language, isActive: true },
        data: { isActive: false },
      });
      return tx.contractTemplate.create({
        data: {
          companyId: user.companyId,
          type: templateType,
          language,
          fileKey: result.key,
          originalFileName,
          uploadedByName: user.name,
          isActive: true,
        },
      });
    });

    revalidatePath("/tanimlar/firma-ayarlari");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "CONTRACT_TEMPLATE",
      entityId: created.id,
      entityName: originalFileName,
      metadata: {
        fileKey: result.key,
        type: templateType,
        language,
      },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/firma-ayarlari/actions:uploadContractTemplate") };
  }
}
