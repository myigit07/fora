"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import { uploadFile, MAX_FILE_SIZE_BYTES, PDF_ONLY_TYPES } from "@/lib/storage";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";

// Stored display name cap — the original name is only a label; the R2 key is a UUID.
const MAX_FILE_NAME_LENGTH = 200;

// İmzalı Sözleşme yükleme — ıslak imzalı sözleşmenin taranmış PDF'i. Her yükleme
// YENİ bir SignedContractUpload satırı olarak eklenir (üzerine yazma yok), böylece
// geçmiş yüklemeler görüntülenebilir kalır. Yalnızca PDF (magic-byte doğrulamalı),
// varsayılan 10 MB sınırı. Yetki: şimdilik tüm roller (FINANS/SATIS/YONETICI) —
// rol-yetki yeniden yapılandırmasında ele alınacak (bkz. CLAUDE.md "Roles").
export async function uploadSignedContract(formData: FormData) {
  try {
    const user = await requireUser();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
