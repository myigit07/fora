import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { ROLE_LABELS } from "@/lib/labels";
import { FirmaAyarlariClient } from "./firma-ayarlari-client";
import { parseStringArray } from "./schema";
import { CONTRACT_LANGUAGES } from "@/lib/contract/language";

export const dynamic = "force-dynamic";

// Presigning throws if R2 is unconfigured or the SDK errors — the page must
// still render without the download link, so failures degrade to null.
async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

export default async function FirmaAyarlariPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — SATIS şu an FINANS/YONETICI
  // ile eşit erişimli (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye
  // yönlendirilmeli (Firma Kartı banka/IBAN içerir). YONETICI salt-okunur. bkz. CLAUDE.md "Roles".

  const [company, users, currencyOptions, contractTemplate] = await Promise.all([
    prisma.company.findUniqueOrThrow({
      where: { id: user.companyId },
      select: {
        name: true,
        logoUrl: true,
        address: true,
        contactPhones: true,
        contactEmails: true,
        salesContacts: { select: { userId: true } },
        bankAccounts: {
          select: {
            id: true,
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
    }),
    prisma.user.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true, role: true, isActive: true },
      orderBy: { name: "asc" },
    }),
    prisma.currencyOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.contractTemplate.findMany({
      where: { companyId: user.companyId, isActive: true },
      orderBy: { uploadedAt: "desc" },
      select: {
        id: true,
        type: true,
        language: true,
        fileKey: true,
        originalFileName: true,
        uploadedByName: true,
        uploadedAt: true,
      },
    }),
  ]);

  // One active template per slot: (TEKLI single-sale / TOPLU multi-apartment) ×
  // Sözleşme dili (TR / TR_RU / TR_EN) — six independent slots.
  const templateSlots = await Promise.all(
    (["TEKLI", "TOPLU"] as const).flatMap((type) =>
      CONTRACT_LANGUAGES.map(async (language) => {
        const t = contractTemplate.find((x) => x.type === type && x.language === language) ?? null;
        const url = await safePresign(t?.fileKey ?? null);
        return {
          type,
          language,
          template: t
            ? {
                originalFileName: t.originalFileName,
                uploadedByName: t.uploadedByName,
                uploadedAt: t.uploadedAt.toISOString(),
                downloadUrl: url,
              }
            : null,
        };
      })
    )
  );

  return (
    <FirmaAyarlariClient
      canEdit={user.role !== "YONETICI"}
      company={{
        name: company.name,
        logoUrl: company.logoUrl,
        address: company.address,
        contactPhones: parseStringArray(company.contactPhones),
        contactEmails: parseStringArray(company.contactEmails),
        salesContactUserIds: company.salesContacts.map((s) => s.userId),
        bankAccounts: company.bankAccounts,
      }}
      users={users.map((u) => ({
        id: u.id,
        name: u.name,
        roleLabel: ROLE_LABELS[u.role] ?? u.role,
        isActive: u.isActive,
      }))}
      currencyOptions={currencyOptions.map((c) => c.name)}
      templateSlots={templateSlots}
    />
  );
}
