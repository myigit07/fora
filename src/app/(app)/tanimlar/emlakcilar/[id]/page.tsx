import { notFound, redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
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
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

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
      where: { isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  if (!agent || agent.companyId !== user.companyId) {
    notFound();
  }

  const signatureUrl = await safePresign(agent.signatureCircularKey);

  return (
    <AcenteKartiClient
      canEdit={user.role === "FINANS"}
      currencyOptions={currencyOptions.map((c) => c.name)}
      agent={{
        id: agent.id,
        name: agent.name,
        firmName: agent.firmName,
        phone: agent.phone,
        email: agent.email,
        taxNo: agent.taxNo,
        owner: agent.owner,
        authorizedPerson: agent.authorizedPerson,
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
