"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import {
  uploadFile,
  deleteFile,
  getFileBytes,
  MAX_PHOTO_SIZE_BYTES,
  IMAGE_ONLY_TYPES,
  DOCX_ONLY_TYPES,
  MAX_DOCX_SIZE_BYTES,
} from "@/lib/storage";
import {
  buildBundledContractTemplateData,
  fillContractTemplate,
  type BundledAgentChoice,
} from "@/lib/contract/fill";
import { getCatalogNameMaps } from "@/lib/contract/feature-name-maps";
import {
  CONTRACT_LANGUAGE_FILE_SUFFIX,
  CONTRACT_LANGUAGE_LABELS,
  parseContractLanguage,
} from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import { buildFloorPlanImages } from "@/lib/contract/floor-plan";
import { customerIsBuyer } from "@/lib/customer-sales-where";
import { normalizePhoneInput, resolvePhoneForWrite } from "@/lib/phone-validation";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import {
  customerSchema,
  customerNoteSchema,
  type CustomerFormValues,
  type CustomerNoteValues,
} from "./schema";
import { actionErrorMessage } from "@/lib/action-error";
import { UserError } from "@/lib/user-error";

// Contract include shape (mirrors the single-sale generateContract include) so
// each sale satisfies ContractSaleInput for the bundled fill engine.
const CONTRACT_SALE_INCLUDE = {
  company: {
    select: {
      name: true,
      address: true,
      contactPhones: true,
      contactEmails: true,
      bankAccounts: {
        select: {
          currency: true,
          bankNameBranch: true,
          bankName: true,
          branchName: true,
          accountName: true,
          bankAddress: true,
          iban: true,
          swift: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  },
  project: true,
  apartment: true,
  agent: true,
  companyAuthority: { select: { name: true } },
  installments: { orderBy: { installmentNo: "asc" } },
  expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  // v2/Faz 2: the bundled {#alicilar} loop (top-level union + per-daire) reads each
  // sale's contract buyer list (Contract.customers), not the removed SaleCustomer.
  contract: {
    select: {
      // v2 CHANGE 3: payment mode drives the Toplu {#ortak_mi}/{#daire_bazli_mi}
      // branch; the ORTAK shared plan lives at the contract level (contractId set,
      // saleId null) — Contract.installments returns exactly those (empty for a
      // DAIRE_BAZLI contract), feeding the top-level {#taksitler} inside {#ortak_mi}.
      paymentEntryMode: true,
      // Read-only lock: a cancelled contract's sale never gets a new document.
      cancelledAt: true,
      // Word para etiketleri sözleşme biriminde ({para_birimi}).
      currency: true,
      installments: {
        orderBy: { installmentNo: "asc" },
        select: { installmentNo: true, dueDate: true, amount: true },
      },
      customers: {
        orderBy: { sortOrder: "asc" },
        select: {
          customerId: true,
          sortOrder: true,
          ownershipPercent: true,
          // Full detail: singular alici_* tags come from the first buyer (v2).
          customer: {
            select: {
              name: true,
              nationality: true,
              passportNo: true,
              motherName: true,
              fatherName: true,
              address: true,
              phone: true,
              email: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.SaleInclude;

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "musteri";
}

// Loads a customer and enforces tenant isolation — every action re-verifies the
// row belongs to the caller's company (there is no automatic Prisma scoping).
async function getOwnedCustomer(id: string, companyId: string) {
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer || customer.companyId !== companyId) return null;
  return customer;
}

export async function createCustomer(input: CustomerFormValues) {
  try {
    const user = await requirePermission("customer.write");
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;
    // Müşteri telefonu: girilirse ülke kodu zorunlu (uluslararası biçimde saklanır).
    const phone = normalizePhoneInput(d.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    const customer = await prisma.customer.create({
      data: {
        companyId: user.companyId,
        name: d.name,
        nationality: d.nationality || null,
        dateOfBirth: d.dateOfBirth ?? null,
        motherName: d.motherName || null,
        fatherName: d.fatherName || null,
        passportNo: d.passportNo || null,
        passportCountry: d.passportCountry || null,
        address: d.address || null,
        phone: phone.value,
        email: d.email || null,
      },
    });

    revalidatePath("/tanimlar/musteriler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "CUSTOMER",
      entityId: customer.id,
      entityName: customer.name,
    });

    return { success: true as const, id: customer.id };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:createCustomer") };
  }
}

export async function updateCustomer(id: string, input: CustomerFormValues) {
  try {
    const user = await requirePermission("customer.write");
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const existing = await getOwnedCustomer(id, user.companyId);
    if (!existing) {
      return { error: "Müşteri bulunamadı." };
    }
    const d = parsed.data;
    // Değişmeyen kayıtlı telefon doğrulanmadan korunur; değiştiyse ülke kodu zorunlu.
    const phone = resolvePhoneForWrite(d.phone, existing.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    await prisma.customer.update({
      where: { id },
      data: {
        name: d.name,
        nationality: d.nationality || null,
        dateOfBirth: d.dateOfBirth ?? null,
        motherName: d.motherName || null,
        fatherName: d.fatherName || null,
        passportNo: d.passportNo || null,
        passportCountry: d.passportCountry || null,
        address: d.address || null,
        phone: phone.value,
        email: d.email || null,
      },
    });

    revalidatePath("/tanimlar/musteriler");
    revalidatePath(`/tanimlar/musteriler/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CUSTOMER",
      entityId: id,
      entityName: d.name,
      oldValues: {
        name: existing.name,
        nationality: existing.nationality,
        motherName: existing.motherName,
        fatherName: existing.fatherName,
        passportNo: existing.passportNo,
        passportCountry: existing.passportCountry,
        address: existing.address,
        phone: existing.phone,
        email: existing.email,
      },
      newValues: {
        name: d.name,
        nationality: d.nationality || null,
        motherName: d.motherName || null,
        fatherName: d.fatherName || null,
        passportNo: d.passportNo || null,
        passportCountry: d.passportCountry || null,
        address: d.address || null,
        phone: phone.value,
        email: d.email || null,
      },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:updateCustomer") };
  }
}

// Shared upload handler for the two customer file fields. `field` selects the
// tighter photo constraints (<=3 MB image-only) vs. the standard passport-PDF
// limits (10 MB pdf/png/jpg), the R2 key prefix, and which column to persist to.
type GuardedUser = Awaited<ReturnType<typeof requirePermission>>;

async function uploadCustomerFile(
  user: GuardedUser,
  formData: FormData,
  field: "photo" | "passport"
) {

  const id = String(formData.get("customerId") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "Dosya bulunamadı." };
  }

  const customer = await getOwnedCustomer(id, user.companyId);
  if (!customer) {
    return { error: "Müşteri bulunamadı." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await uploadFile({
    bytes,
    declaredType: file.type,
    // Company-scoped key. Objects uploaded under the old `customers/<id>/…` prefix stay
    // where they are: reads always use the key stored on the row.
    keyPrefix: `companies/${user.companyId}/customers/${id}/${field}`,
    constraints:
      field === "photo"
        ? { maxBytes: MAX_PHOTO_SIZE_BYTES, allowedTypes: IMAGE_ONLY_TYPES }
        : undefined,
  });
  if (!result.ok) {
    return { error: result.error };
  }

  const previousKey = field === "photo" ? customer.photoKey : customer.passportPdfKey;

  await prisma.customer.update({
    where: { id },
    data: field === "photo" ? { photoKey: result.key } : { passportPdfKey: result.key },
  });

  // Best-effort cleanup of the replaced object — a stale orphan must never block
  // the successful upload that already persisted.
  if (previousKey) {
    try {
      await deleteFile(previousKey);
    } catch {
      // ignore — orphaned object, not a user-facing failure
    }
  }

  revalidatePath(`/tanimlar/musteriler/${id}`);

  await createAuditLog({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    action: "UPDATE",
    entityType: "CUSTOMER",
    entityId: id,
    entityName: customer.name,
    metadata: { field: field === "photo" ? "photo" : "passportPdf" },
  });

  return { success: true as const };
}

export async function uploadCustomerPhoto(formData: FormData) {
  try {
    const user = await requirePermission("customer.write");
    return await uploadCustomerFile(user, formData, "photo");
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:uploadCustomerPhoto") };
  }
}

export async function uploadCustomerPassportPdf(formData: FormData) {
  try {
    const user = await requirePermission("customer.write");
    return await uploadCustomerFile(user, formData, "passport");
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:uploadCustomerPassportPdf") };
  }
}

async function removeCustomerFile(user: GuardedUser, id: string, field: "photo" | "passport") {
  const customer = await getOwnedCustomer(id, user.companyId);
  if (!customer) {
    return { error: "Müşteri bulunamadı." };
  }

  const key = field === "photo" ? customer.photoKey : customer.passportPdfKey;
  if (!key) {
    return { success: true as const };
  }

  try {
    await deleteFile(key);
  } catch {
    // ignore — still clear the reference so the UI reflects removal
  }

  await prisma.customer.update({
    where: { id },
    data: field === "photo" ? { photoKey: null } : { passportPdfKey: null },
  });

  revalidatePath(`/tanimlar/musteriler/${id}`);

  await createAuditLog({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    action: "UPDATE",
    entityType: "CUSTOMER",
    entityId: id,
    entityName: customer.name,
    metadata: { field: field === "photo" ? "photoRemoved" : "passportPdfRemoved" },
  });

  return { success: true as const };
}

export async function removeCustomerPhoto(id: string) {
  try {
    const user = await requirePermission("customer.write");
    return await removeCustomerFile(user, id, "photo");
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:removeCustomerPhoto") };
  }
}

export async function removeCustomerPassportPdf(id: string) {
  try {
    const user = await requirePermission("customer.write");
    return await removeCustomerFile(user, id, "passport");
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:removeCustomerPassportPdf") };
  }
}

// Adds a new note. History is append-only: this never overwrites an earlier
// note, so the current note is the most recent row and every prior value stays
// queryable as history (surfaced in the "Müşteri Not Tarihçesi" modal).
export async function addCustomerNote(customerId: string, input: CustomerNoteValues) {
  try {
    const user = await requirePermission("note.add");
    const parsed = customerNoteSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz not." };
    }
    const customer = await getOwnedCustomer(customerId, user.companyId);
    if (!customer) {
      return { error: "Müşteri bulunamadı." };
    }

    await prisma.customerNote.create({
      data: {
        customerId,
        content: parsed.data.content.trim(),
        createdById: user.id,
        createdByName: user.name,
      },
    });

    revalidatePath(`/tanimlar/musteriler/${customerId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CUSTOMER",
      entityId: customerId,
      entityName: customer.name,
      metadata: { field: "note" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:addCustomerNote") };
  }
}

// Multi-apartment ("Toplu Sözleşme") generation from the Müşteri Kartı: fills the
// company's active TOPLU template with the customer's SELECTED sales (one
// {#daireler} element each), stores the result in R2, records ONE
// GeneratedContract (saleId null, customerId set) + one GeneratedContractSale per
// included sale + an audit row, and returns the .docx (base64) for download.
// FINANS-only; every sale is re-verified to belong to this customer + company.
export async function generateBundledContract(
  customerId: string,
  saleIds: string[],
  // Only consulted when the selected sales DISAGREE on their Acente (the dialog
  // forces one of these on mismatch; ignored when they agree). See resolveBundledAgent.
  agentChoice?: BundledAgentChoice,
  // When invoked from a Sözleşme Kartı (all sales share ONE contract), tag the
  // generated row with that contractId so it appears in that contract's history.
  // Omitted for the Müşteri Kartı flow (a customer's sales can span contracts).
  contractId?: string,
  // Sözleşme dili picked in the dialog (asked every time, never stored on the
  // Contract) — selects WHICH active TOPLU template is filled. Validated below.
  language?: ContractLanguage
) {
  try {
    const user = await requirePermission("contract.word.generate");

    const lang = parseContractLanguage(language);
    if (!lang) {
      return { error: "Sözleşme dili seçilmedi." };
    }

    const customer = await getOwnedCustomer(customerId, user.companyId);
    if (!customer) {
      return { error: "Müşteri bulunamadı." };
    }

    // When invoked from a Sözleşme Kartı the client-sent contractId tags the
    // history row, so it must be THIS company's contract (else a document could be
    // attached to another tenant's / an unrelated contract's history) and not
    // cancelled (read-only). Every selected sale must belong to it (checked below).
    if (contractId) {
      const parent = await prisma.contract.findFirst({
        where: { id: contractId, companyId: user.companyId },
        select: { cancelledAt: true },
      });
      if (!parent) return { error: "Sözleşme bulunamadı." };
      if (isContractCancelled(parent)) return { error: CONTRACT_CANCELLED_ERROR };
    }

    const uniqueIds = Array.from(new Set(saleIds));
    if (uniqueIds.length === 0) {
      return { error: "En az bir daire seçin." };
    }

    // Tenant + ownership check: every id must resolve to a sale THIS customer is a
    // BUYER on (PRIMARY or co-buyer) in THIS company. A mismatch (count differs)
    // means a stale/forged id or a sale the customer doesn't co-own.
    const sales = await prisma.sale.findMany({
      where: {
        id: { in: uniqueIds },
        ...customerIsBuyer(customerId),
        companyId: user.companyId,
      },
      include: CONTRACT_SALE_INCLUDE,
      orderBy: { contractDate: "asc" },
    });
    if (sales.length !== uniqueIds.length) {
      return { error: "Seçilen satışların bazıları bu müşteriye ait değil." };
    }
    // Cancel is the single lock: no new document for any sale of a cancelled contract
    // (the Müşteri Kartı flow passes no contractId, so the parent check above is not enough).
    if (sales.some((s) => isContractCancelled(s.contract))) {
      return { error: CONTRACT_CANCELLED_ERROR };
    }
    if (contractId && sales.some((s) => s.contractId !== contractId)) {
      return { error: "Seçilen satışların tümü bu sözleşmeye ait olmalıdır." };
    }
    // v2: every included sale must carry its contract's buyer list. If any is empty
    // we stop rather than silently falling back to the primary buyer.
    if (sales.some((s) => !s.contract || s.contract.customers.length === 0)) {
      return { error: "Seçilen satışlardan birinin sözleşme alıcı listesi boş — toplu sözleşme oluşturulamadı." };
    }

    const template = await prisma.contractTemplate.findFirst({
      where: { companyId: user.companyId, type: "TOPLU", language: lang, isActive: true },
      orderBy: { uploadedAt: "desc" },
    });
    if (!template) {
      return {
        error: `${CONTRACT_LANGUAGE_LABELS[lang]} aktif toplu sözleşme şablonu bulunamadı. Firma Kartından bu dil için bir toplu sözleşme şablonu yükleyin.`,
      };
    }

    let templateBytes: Uint8Array;
    try {
      templateBytes = await getFileBytes(template.fileKey);
    } catch {
      return { error: "Sözleşme şablonu dosyası okunamadı." };
    }

    // Rusça + İngilizce katalog adları (her üretimde ikisi de doldurulur).
    const catalogNames = await getCatalogNameMaps(user.companyId);

    // Floor plans for every included apartment (image plans embedded at the end;
    // PDF/missing → per-daire non-blocking warning; generation always continues).
    const { images: planImages, warnings: planWarnings } = await buildFloorPlanImages(
      sales.map((s) => ({
        id: s.apartment.id,
        planKey: s.apartment.planKey,
        label: s.apartment.unitNo,
      }))
    );
    const imagePlanIds = new Set(Object.keys(planImages));

    let filled: Uint8Array;
    try {
      const data = buildBundledContractTemplateData(
        customer,
        sales,
        catalogNames,
        imagePlanIds,
        agentChoice
      );
      filled = fillContractTemplate(templateBytes, data, planImages);
    } catch (e) {
      return {
        error:
          e instanceof UserError
            ? e.message
            : "Şablon doldurulurken bir hata oluştu. Şablondaki etiketlerin doğru yazıldığından emin olun.",
      };
    }

    const upload = await uploadFile({
      bytes: filled,
      keyPrefix: `companies/${user.companyId}/generated-contracts/bundled/${customerId}`,
      constraints: { maxBytes: MAX_DOCX_SIZE_BYTES, allowedTypes: DOCX_ONLY_TYPES },
    });
    if (!upload.ok) {
      return { error: upload.error };
    }

    const stamp = new Date()
      .toISOString()
      .slice(0, 16)
      .replace(/[-:T]/g, "")
      .replace(/(\d{8})(\d{4})/, "$1-$2");
    const fileName = `toplu-sozlesme-${slugify(customer.name)}-${stamp}-${CONTRACT_LANGUAGE_FILE_SUFFIX[lang]}.docx`;

    const generated = await prisma.$transaction(async (tx) => {
      const row = await tx.generatedContract.create({
        data: {
          saleId: null,
          customerId,
          contractId: contractId ?? null,
          templateId: template.id,
          fileKey: upload.key,
          fileName,
          generatedByName: user.name,
          language: lang,
        },
      });
      await tx.generatedContractSale.createMany({
        data: sales.map((s) => ({
          generatedContractId: row.id,
          saleId: s.id,
        })),
      });
      return row;
    });

    // NOTE: intentionally NO revalidatePath here — same reason as generateContract
    // (see satislar/[id]/actions.ts). revalidatePath inside this action would make
    // Next auto-refetch the Müşteri Kartı RSC payload the instant the action
    // resolves, racing with / interrupting the .docx download the client starts
    // next on mobile. The client refreshes the "Toplu Sözleşme Geçmişi" via a
    // DELAYED router.refresh() after the download initiates instead; the page is
    // force-dynamic so it gets fresh data without revalidation.

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CONTRACT_GENERATED",
      entityType: "GENERATED_CONTRACT",
      entityId: generated.id,
      entityName: customer.name,
      metadata: {
        bundled: true,
        customerId,
        saleIds: sales.map((s) => s.id),
        templateId: template.id,
        fileKey: upload.key,
        fileName,
        language: lang,
      },
    });

    return {
      success: true as const,
      fileName,
      fileBase64: Buffer.from(filled).toString("base64"),
      warnings: planWarnings,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/musteriler/actions:generateBundledContract") };
  }
}
