"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import {
  uploadFile,
  deleteFile,
  MAX_PHOTO_SIZE_BYTES,
  IMAGE_ONLY_TYPES,
} from "@/lib/storage";
import {
  customerSchema,
  customerNoteSchema,
  type CustomerFormValues,
  type CustomerNoteValues,
} from "./schema";

// Loads a customer and enforces tenant isolation — every action re-verifies the
// row belongs to the caller's company (there is no automatic Prisma scoping).
async function getOwnedCustomer(id: string, companyId: string) {
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer || customer.companyId !== companyId) return null;
  return customer;
}

export async function createCustomer(input: CustomerFormValues) {
  try {
    const user = await requireFinans();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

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
        phone: d.phone || null,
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateCustomer(id: string, input: CustomerFormValues) {
  try {
    const user = await requireFinans();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const existing = await getOwnedCustomer(id, user.companyId);
    if (!existing) {
      return { error: "Müşteri bulunamadı." };
    }
    const d = parsed.data;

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
        phone: d.phone || null,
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
        phone: d.phone || null,
        email: d.email || null,
      },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Shared upload handler for the two customer file fields. `field` selects the
// tighter photo constraints (<=3 MB image-only) vs. the standard passport-PDF
// limits (10 MB pdf/png/jpg), the R2 key prefix, and which column to persist to.
async function uploadCustomerFile(
  formData: FormData,
  field: "photo" | "passport"
) {
  const user = await requireFinans();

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
    keyPrefix: `customers/${id}/${field}`,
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
    return await uploadCustomerFile(formData, "photo");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function uploadCustomerPassportPdf(formData: FormData) {
  try {
    return await uploadCustomerFile(formData, "passport");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

async function removeCustomerFile(id: string, field: "photo" | "passport") {
  const user = await requireFinans();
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
    return await removeCustomerFile(id, "photo");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function removeCustomerPassportPdf(id: string) {
  try {
    return await removeCustomerFile(id, "passport");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Adds a new note. History is append-only: this never overwrites an earlier
// note, so the current note is the most recent row and every prior value stays
// queryable as history (surfaced in the "Müşteri Not Tarihçesi" modal).
export async function addCustomerNote(customerId: string, input: CustomerNoteValues) {
  try {
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
