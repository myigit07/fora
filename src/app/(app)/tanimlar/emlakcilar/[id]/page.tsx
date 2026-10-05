import { notFound } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import {
  getAgentSalesWithCommission,
  loadAgentCommissionPayments,
  loadAgentCommissionTargets,
} from "@/lib/agent-commissions";
import { AcenteKartiClient } from "./acente-karti-client";

export const dynamic = "force-dynamic";

// Presigning throws if R2 is unconfigured or the SDK errors — the card must
// still render (fields, notes) without the file, so failures degrade to null.
async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

export default async function AcenteKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — FINANS/YONETICI ile eşit
  // erişim (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye. bkz. CLAUDE.md.

  const { id } = await params;
  const [agent, currencyOptions] = await Promise.all([
    prisma.agent.findUnique({
      where: { id },
      include: {
        notes: { orderBy: { createdAt: "desc" } },
        bankAccounts: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            currency: true,
            bankNameBranch: true,
            iban: true,
            swift: true,
          },
        },
        officeAddresses: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, label: true, address: true },
        },
      },
    }),
    prisma.currencyOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  if (!agent || agent.companyId !== user.companyId) {
    notFound();
  }

  // GEÇİCİ (2026-09-11): SATIS de düzenleyebilir; YONETICI salt-okunur (rol mantığı aynen).
  const canEdit = user.role !== "YONETICI";
  const [signatureUrl, salesCommissions, commissionPayments, commissionTargets] = await Promise.all([
    safePresign(agent.signatureCircularKey),
    getAgentSalesWithCommission(agent.id, user.companyId),
    loadAgentCommissionPayments(agent.id, user.companyId),
    // "Komisyon Ödemesi Ekle" seçicisi — yalnız yazabilen kullanıcıya.
    canEdit ? loadAgentCommissionTargets(agent.id, user.companyId) : Promise.resolve([]),
  ]);

  return (
    <AcenteKartiClient
      canEdit={canEdit}
      commissionTargets={commissionTargets}
      currencyOptions={currencyOptions.map((c) => c.name)}
      commissionPayments={commissionPayments}
      salesCommissions={salesCommissions.map((s) => ({
        id: s.id,
        contractId: s.contractId,
        projectName: s.projectName,
        unitNo: s.unitNo,
        contractDate: s.contractDate.toISOString(),
        currentSalesRepNames: s.currentSalesRepNames,
        salePriceEur: s.salePriceEur,
        commissionAmountEur: s.commissionAmountEur,
        commissionPaidEur: s.commissionPaidEur,
        commissionRemainingEur: s.commissionRemainingEur,
        currency: s.currency,
        salePrice: s.salePrice,
        commissionAmount: s.commissionAmount,
        commissionPaid: s.commissionPaid,
        commissionRemaining: s.commissionRemaining,
      }))}
      agent={{
        id: agent.id,
        name: agent.name,
        firmName: agent.firmName,
        phone: agent.phone,
        email: agent.email,
        taxNo: agent.taxNo,
        legalAddress: agent.legalAddress,
        collectionAuthorizedPerson: agent.collectionAuthorizedPerson,
        commissionRateNote: agent.commissionRateNote,
        hasSignatureCircular: !!agent.signatureCircularKey,
      }}
      signatureUrl={signatureUrl}
      bankAccounts={agent.bankAccounts}
      officeAddresses={agent.officeAddresses}
      notes={agent.notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        createdByName: n.createdByName,
      }))}
    />
  );
}
