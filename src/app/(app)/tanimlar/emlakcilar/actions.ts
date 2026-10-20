"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import { uploadFile, deleteFile, deleteFileBestEffort } from "@/lib/storage";
import { normalizePhoneInput, resolvePhoneForWrite } from "@/lib/phone-validation";
import {
  bankAccountSchema,
  normalizeBankCode,
  type BankAccountValues,
} from "@/lib/bank-account-schema";
import {
  agentSchema,
  agentCardSchema,
  agentNoteSchema,
  agentOfficeAddressSchema,
  type AgentFormValues,
  type AgentCardValues,
  type AgentNoteValues,
  type AgentOfficeAddressValues,
} from "./schema";
import { actionErrorMessage } from "@/lib/action-error";

// Loads an agent and enforces tenant isolation — every card action re-verifies
// the row belongs to the caller's company (there is no automatic Prisma scoping).
async function getOwnedAgent(id: string, companyId: string) {
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent || agent.companyId !== companyId) return null;
  return agent;
}

export async function createAgent(input: AgentFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const parsed = agentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    // Acente telefonu: müşteriyle aynı kural — girilirse ülke kodu zorunlu.
    const phone = normalizePhoneInput(parsed.data.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    const agent = await prisma.agent.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        firmName: parsed.data.firmName || null,
        phone: phone.value,
        email: parsed.data.email || null,
      },
    });
    revalidatePath("/tanimlar/emlakcilar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "AGENT",
      entityId: agent.id,
      entityName: agent.name,
      newValues: toAuditJson(agent),
    });

    return {
      success: true as const,
      agent: {
        id: agent.id,
        name: agent.name,
        firmName: agent.firmName,
      },
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:createAgent") };
  }
}

export async function updateAgent(id: string, input: AgentFormValues) {
  try {
    const user = await requirePermission("definitions.write");
    const parsed = agentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.agent.findUnique({ where: { id } });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Acente bulunamadı." };
    }
    // Değişmeyen kayıtlı telefon doğrulanmadan korunur.
    const phone = resolvePhoneForWrite(parsed.data.phone, existing.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    const updated = await prisma.agent.update({
      where: { id },
      data: {
        name: parsed.data.name,
        firmName: parsed.data.firmName || null,
        phone: phone.value,
        email: parsed.data.email || null,
      },
    });
    revalidatePath("/tanimlar/emlakcilar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: id,
      entityName: updated.name,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:updateAgent") };
  }
}

export async function deleteAgent(id: string) {
  try {
    const user = await requirePermission("definitions.delete");
    const existing = await prisma.agent.findUnique({
      where: { id },
      include: { _count: { select: { sales: true, commissionPayments: true } } },
    });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Acente bulunamadı." };
    }
    if (existing._count.sales > 0) {
      return {
        error: "Bu acenteye ait satış kayıtları olduğu için silinemez.",
      };
    }

    await prisma.agent.delete({ where: { id } });
    await deleteFileBestEffort(existing.signatureCircularKey, "imza sirküleri");
    revalidatePath("/tanimlar/emlakcilar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "AGENT",
      entityId: id,
      entityName: existing.name,
      oldValues: toAuditJson(existing),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:deleteAgent") };
  }
}

// Full Acente Kartı scalar update (every editable field incl. the Step-6
// additions). The list's quick inline edit (updateAgent) covers the core fields
// only — both coexist, mirroring updateProject vs updateProjectCard.
export async function updateAgentCard(id: string, input: AgentCardValues) {
  try {
    const user = await requirePermission("definitions.write");
    const existing = await getOwnedAgent(id, user.companyId);
    if (!existing) {
      return { error: "Acente bulunamadı." };
    }
    const parsed = agentCardSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;
    // Değişmeyen kayıtlı telefon doğrulanmadan korunur.
    const phone = resolvePhoneForWrite(d.phone, existing.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    const updated = await prisma.agent.update({
      where: { id },
      data: {
        name: d.name,
        firmName: d.firmName || null,
        phone: phone.value,
        email: d.email || null,
        taxNo: d.taxNo || null,
        legalAddress: d.legalAddress || null,
        collectionAuthorizedPerson: d.collectionAuthorizedPerson || null,
        commissionRateNote: d.commissionRateNote || null,
      },
    });
    revalidatePath("/tanimlar/emlakcilar");
    revalidatePath(`/tanimlar/emlakcilar/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: id,
      entityName: updated.name,
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:updateAgentCard") };
  }
}

// Uploads (or replaces) the İmza sirküleri document. Standard 10 MB pdf/png/jpg
// limits. Best-effort cleanup of the previous object mirrors the customer files.
export async function uploadAgentSignatureCircular(formData: FormData) {
  try {
    const user = await requirePermission("definitions.write");
    const id = String(formData.get("agentId") ?? "");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { error: "Dosya bulunamadı." };
    }

    const agent = await getOwnedAgent(id, user.companyId);
    if (!agent) {
      return { error: "Acente bulunamadı." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await uploadFile({
      bytes,
      declaredType: file.type,
      keyPrefix: `agents/${id}/signature-circular`,
    });
    if (!result.ok) {
      return { error: result.error };
    }

    const previousKey = agent.signatureCircularKey;
    await prisma.agent.update({
      where: { id },
      data: { signatureCircularKey: result.key },
    });

    if (previousKey) {
      try {
        await deleteFile(previousKey);
      } catch {
        // ignore — orphaned object, not a user-facing failure
      }
    }

    revalidatePath(`/tanimlar/emlakcilar/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: id,
      entityName: agent.name,
      metadata: { field: "signatureCircular" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:uploadAgentSignatureCircular") };
  }
}

export async function removeAgentSignatureCircular(id: string) {
  try {
    const user = await requirePermission("definitions.write");
    const agent = await getOwnedAgent(id, user.companyId);
    if (!agent) {
      return { error: "Acente bulunamadı." };
    }
    if (!agent.signatureCircularKey) {
      return { success: true as const };
    }

    try {
      await deleteFile(agent.signatureCircularKey);
    } catch {
      // ignore — still clear the reference so the UI reflects removal
    }

    await prisma.agent.update({
      where: { id },
      data: { signatureCircularKey: null },
    });

    revalidatePath(`/tanimlar/emlakcilar/${id}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: id,
      entityName: agent.name,
      metadata: { field: "signatureCircularRemoved" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:removeAgentSignatureCircular") };
  }
}

// Adds a new Acente note. History is append-only (see AgentNote): never
// overwrites, so the current note is the most recent row and every prior value
// stays queryable as history ("Acente Not Tarihçesi" modal).
export async function addAgentNote(agentId: string, input: AgentNoteValues) {
  try {
    const user = await requirePermission("note.add");
    const parsed = agentNoteSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz not." };
    }
    const agent = await getOwnedAgent(agentId, user.companyId);
    if (!agent) {
      return { error: "Acente bulunamadı." };
    }

    await prisma.agentNote.create({
      data: {
        agentId,
        content: parsed.data.content.trim(),
        createdById: user.id,
        createdByName: user.name,
      },
    });

    revalidatePath(`/tanimlar/emlakcilar/${agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: agentId,
      entityName: agent.name,
      metadata: { field: "note" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:addAgentNote") };
  }
}

// Bank accounts — mirrors the Firma Kartı flow (addCompanyBankAccount); the
// currency catalog + IBAN normalisation are reused, never forked.
export async function addAgentBankAccount(agentId: string, input: BankAccountValues) {
  try {
    const user = await requirePermission("definitions.write");
    const agent = await getOwnedAgent(agentId, user.companyId);
    if (!agent) {
      return { error: "Acente bulunamadı." };
    }
    const parsed = bankAccountSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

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

    const last = await prisma.agentBankAccount.findFirst({
      where: { agentId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const created = await prisma.agentBankAccount.create({
      data: {
        agentId,
        currency: d.currency,
        bankNameBranch: d.bankNameBranch,
        iban,
        swift,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    revalidatePath(`/tanimlar/emlakcilar/${agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: agentId,
      entityName: d.bankNameBranch,
      metadata: { field: "bankAccountAdded", bankAccountId: created.id, currency: d.currency },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:addAgentBankAccount") };
  }
}

export async function deleteAgentBankAccount(id: string) {
  try {
    const user = await requirePermission("definitions.write");
    const existing = await prisma.agentBankAccount.findUnique({
      where: { id },
      include: { agent: { select: { companyId: true, name: true } } },
    });
    if (!existing || existing.agent.companyId !== user.companyId) {
      return { error: "Banka hesabı bulunamadı." };
    }

    await prisma.agentBankAccount.delete({ where: { id } });
    revalidatePath(`/tanimlar/emlakcilar/${existing.agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: existing.agentId,
      entityName: existing.agent.name,
      metadata: { field: "bankAccountRemoved", bankAccountId: id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:deleteAgentBankAccount") };
  }
}

// Office/branch addresses — a repeatable related table separate from the single
// legalAddress. Added/removed individually.
export async function addAgentOfficeAddress(
  agentId: string,
  input: AgentOfficeAddressValues
) {
  try {
    const user = await requirePermission("definitions.write");
    const agent = await getOwnedAgent(agentId, user.companyId);
    if (!agent) {
      return { error: "Acente bulunamadı." };
    }
    const parsed = agentOfficeAddressSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const last = await prisma.agentOfficeAddress.findFirst({
      where: { agentId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    await prisma.agentOfficeAddress.create({
      data: {
        agentId,
        label: parsed.data.label?.trim() || null,
        address: parsed.data.address.trim(),
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    revalidatePath(`/tanimlar/emlakcilar/${agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: agentId,
      entityName: agent.name,
      metadata: { field: "officeAddressAdded" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:addAgentOfficeAddress") };
  }
}

export async function deleteAgentOfficeAddress(id: string) {
  try {
    const user = await requirePermission("definitions.write");
    const existing = await prisma.agentOfficeAddress.findUnique({
      where: { id },
      include: { agent: { select: { companyId: true, name: true } } },
    });
    if (!existing || existing.agent.companyId !== user.companyId) {
      return { error: "Adres bulunamadı." };
    }

    await prisma.agentOfficeAddress.delete({ where: { id } });
    revalidatePath(`/tanimlar/emlakcilar/${existing.agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "AGENT",
      entityId: existing.agentId,
      entityName: existing.agent.name,
      metadata: { field: "officeAddressRemoved", officeAddressId: id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "tanimlar/emlakcilar/actions:deleteAgentOfficeAddress") };
  }
}
