"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import { uploadFile, MAX_FILE_SIZE_BYTES, PDF_ONLY_TYPES } from "@/lib/storage";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import { contractNoteSchema, type ContractNoteValues } from "./schema";
import { actionErrorMessage } from "@/lib/action-error";

// Stored display name cap — the original name is only a label; the R2 key is a UUID.
const MAX_FILE_NAME_LENGTH = 200;

// İmzalı Sözleşme yükleme — ıslak imzalı sözleşmenin taranmış PDF'i. Her yükleme
// YENİ bir SignedContractUpload satırı olarak eklenir (üzerine yazma yok), böylece
// geçmiş yüklemeler görüntülenebilir kalır. Yalnızca PDF (magic-byte doğrulamalı),
// varsayılan 10 MB sınırı. Yetki: `contract.signed.upload` (FINANS, SATIS).
export async function uploadSignedContract(formData: FormData) {
  try {
    const user = await requirePermission("contract.signed.upload");
    const contractId = String(formData.get("contractId") ?? "");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Dosya bulunamadı." };
    }

    const contract = await prisma.contract.findUnique({
      where: { id: contractId },
      select: { id: true, companyId: true, contractNumber: true, cancelledAt: true },
    });
    if (!contract || contract.companyId !== user.companyId) {
      return { error: "Sözleşme bulunamadı." };
    }
    if (isContractCancelled(contract)) {
      return { error: CONTRACT_CANCELLED_ERROR };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const upload = await uploadFile({
      bytes,
      declaredType: file.type,
      keyPrefix: `companies/${user.companyId}/signed-contracts/${contract.id}`,
      constraints: { maxBytes: MAX_FILE_SIZE_BYTES, allowedTypes: PDF_ONLY_TYPES },
    });
    if (!upload.ok) {
      return { error: upload.error };
    }

    const originalFileName =
      file.name.trim().slice(0, MAX_FILE_NAME_LENGTH) || "imzali-sozlesme.pdf";
    const created = await prisma.signedContractUpload.create({
      data: {
        contractId: contract.id,
        fileKey: upload.key,
        originalFileName,
        fileSizeBytes: bytes.length,
        uploadedById: user.id,
        uploadedByName: user.name,
      },
    });

    revalidatePath(`/sozlesmeler/${contract.id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "SIGNED_CONTRACT_UPLOADED",
      entityType: "CONTRACT",
      entityId: contract.id,
      entityName: `Sözleşme ${contract.contractNumber}`,
      metadata: {
        uploadId: created.id,
        fileKey: upload.key,
        originalFileName,
        fileSizeBytes: bytes.length,
      },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "sozlesmeler/[id]/actions:uploadSignedContract") };
  }
}

// ---------------------------------------------------------------------------
// Güncel Satış Temsilcisi — ekle / çıkar (Madde 3). Çoklu (1+ kişi), Sözleşme
// seviyesinde. Her değişiklik ContractSalesRepHistory'ye append-only bir satır yazar.
// Kurallar: yalnız AKTİF kullanıcı eklenebilir; en az bir kişi kalmalı; iptal
// edilmiş sözleşmede kapalı. Yetki: `contract.salesRep.edit` (yalnız FINANS).
// ---------------------------------------------------------------------------

const MIN_CURRENT_REPS_ERROR = "En az bir Güncel Satış Temsilcisi kalmalıdır.";

async function getWritableContract(contractId: string, companyId: string) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    select: { id: true, companyId: true, contractNumber: true, cancelledAt: true },
  });
  if (!contract || contract.companyId !== companyId) {
    return { error: "Sözleşme bulunamadı." } as const;
  }
  if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR } as const;
  return { contract } as const;
}

export async function addCurrentSalesRep(contractId: string, userId: string) {
  try {
    const user = await requirePermission("contract.salesRep.edit");
    const found = await getWritableContract(contractId, user.companyId);
    if ("error" in found) return { error: found.error };
    const { contract } = found;

    // Yeni atama → yalnız firmanın aktif kullanıcıları.
    const rep = await prisma.user.findFirst({
      where: { id: userId, companyId: user.companyId, isActive: true },
      select: { id: true, name: true },
    });
    if (!rep) return { error: "Kullanıcı bulunamadı veya aktif değil." };

    const added = await prisma.$transaction(async (tx) => {
      // Serialize concurrent rep changes on this contract (row lock).
      await tx.$queryRaw`SELECT id FROM contracts WHERE id = ${contract.id} FOR UPDATE`;
      const exists = await tx.contractCurrentSalesRep.findUnique({
        where: { contractId_userId: { contractId: contract.id, userId: rep.id } },
        select: { id: true },
      });
      if (exists) return false;
      await tx.contractCurrentSalesRep.create({ data: { contractId: contract.id, userId: rep.id } });
      await tx.contractSalesRepHistory.create({
        data: {
          contractId: contract.id,
          userId: rep.id,
          userName: rep.name,
          action: "ADDED",
          changedById: user.id,
          changedByName: user.name,
        },
      });
      return true;
    });
    if (!added) return { error: `${rep.name} zaten Güncel Satış Temsilcisi.` };

    revalidatePath(`/sozlesmeler/${contract.id}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contract.id,
      entityName: `${contract.contractNumber} · Güncel Satış Temsilcisi eklendi: ${rep.name}`,
      newValues: { currentSalesRepAdded: { userId: rep.id, name: rep.name } },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "sozlesmeler/[id]/actions:addCurrentSalesRep") };
  }
}

export async function removeCurrentSalesRep(contractId: string, userId: string) {
  try {
    const user = await requirePermission("contract.salesRep.edit");
    const found = await getWritableContract(contractId, user.companyId);
    if ("error" in found) return { error: found.error };
    const { contract } = found;

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM contracts WHERE id = ${contract.id} FOR UPDATE`;
      const current = await tx.contractCurrentSalesRep.findMany({
        where: { contractId: contract.id },
        select: { userId: true, user: { select: { name: true } } },
      });
      const target = current.find((r) => r.userId === userId);
      if (!target) return { error: "Bu kişi Güncel Satış Temsilcisi değil." } as const;
      if (current.length <= 1) return { error: MIN_CURRENT_REPS_ERROR } as const;
      await tx.contractCurrentSalesRep.delete({
        where: { contractId_userId: { contractId: contract.id, userId } },
      });
      await tx.contractSalesRepHistory.create({
        data: {
          contractId: contract.id,
          userId,
          userName: target.user.name,
          action: "REMOVED",
          changedById: user.id,
          changedByName: user.name,
        },
      });
      return { name: target.user.name } as const;
    });
    if ("error" in result) return { error: result.error };

    revalidatePath(`/sozlesmeler/${contract.id}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contract.id,
      entityName: `${contract.contractNumber} · Güncel Satış Temsilcisi çıkarıldı: ${result.name}`,
      oldValues: { currentSalesRepRemoved: { userId, name: result.name } },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "sozlesmeler/[id]/actions:removeCurrentSalesRep") };
  }
}

// ---------------------------------------------------------------------------
// Sözleşme Notu — append-only (ContractNote). Her kayıt yeni satır; düzenleme/silme
// yok. Yetki: note.add (YONETICI, FINANS, SATIS — YONETICI'nin tek yazma işlemi).
// İptal edilmiş sözleşmeye de not eklenebilir (iptal kilidi notlara uygulanmaz).
// Firma izolasyonu: sözleşme oturumdaki firmaya ait olmalı. Denetim: UPDATE / CONTRACT
// + metadata.field = "note" (Müşteri/Daire/Acente notlarıyla aynı biçim).
// ---------------------------------------------------------------------------
export async function addContractNote(contractId: string, input: ContractNoteValues) {
  try {
    const user = await requirePermission("note.add");
    const parsed = contractNoteSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz not." };
    }
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: { id: true, contractNumber: true },
    });
    if (!contract) {
      return { error: "Sözleşme bulunamadı." };
    }

    await prisma.contractNote.create({
      data: {
        contractId: contract.id,
        content: parsed.data.content.trim(),
        createdById: user.id,
        createdByName: user.name,
      },
    });

    revalidatePath(`/sozlesmeler/${contract.id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contract.id,
      entityName: `Sözleşme ${contract.contractNumber}`,
      metadata: { field: "note" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "sozlesmeler/[id]/actions:addContractNote") };
  }
}
