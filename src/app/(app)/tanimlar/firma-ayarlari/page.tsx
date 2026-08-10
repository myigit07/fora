import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/labels";
import { FirmaAyarlariClient } from "./firma-ayarlari-client";
import { parseStringArray } from "./schema";

export const dynamic = "force-dynamic";

export default async function FirmaAyarlariPage() {
  const user = await requireUserPage();
  // Firma Kartı carries tenant-wide config incl. bank/IBAN details — SATIS is
  // restricted to /musteri-fisi only (consistent with the other Kartı pages and
  // the SATIS role rule in CLAUDE.md). YONETICI keeps read-only access.
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

  const [company, users, currencyOptions] = await Promise.all([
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
      where: { isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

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
    />
  );
}
