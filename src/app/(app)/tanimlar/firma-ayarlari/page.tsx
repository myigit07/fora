import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { ROLE_LABELS } from "@/lib/labels";
import { FirmaAyarlariClient } from "./firma-ayarlari-client";
import { parseStringArray } from "./schema";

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
  // Firma Kartı carries tenant-wide config incl. bank/IBAN details — SATIS is
  // restricted to /musteri-fisi only (consistent with the other Kartı pages and
  // the SATIS role rule in CLAUDE.md). YONETICI keeps read-only access.
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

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
        fileKey: true,
        originalFileName: true,
        uploadedByName: true,
        uploadedAt: true,
      },
    }),
  ]);

  // One active template per type (TEKLI single-sale / TOPLU multi-apartment).
  const tekliTemplate = contractTemplate.find((t) => t.type === "TEKLI") ?? null;
  const topluTemplate = contractTemplate.find((t) => t.type === "TOPLU") ?? null;
  const [tekliTemplateUrl, topluTemplateUrl] = await Promise.all([
    safePresign(tekliTemplate?.fileKey ?? null),
    safePresign(topluTemplate?.fileKey ?? null),
  ]);
  const toTemplateProp = (
    t: typeof tekliTemplate,
    url: string | null
  ) =>
    t
      ? {
          originalFileName: t.originalFileName,
          uploadedByName: t.uploadedByName,
          uploadedAt: t.uploadedAt.toISOString(),
          downloadUrl: url,
        }
      : null;

  return (
    <FirmaAyarlariClient
      canEdit={user.role === "FINANS"}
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
      tekliTemplate={toTemplateProp(tekliTemplate, tekliTemplateUrl)}
      topluTemplate={toTemplateProp(topluTemplate, topluTemplateUrl)}
    />
  );
}
