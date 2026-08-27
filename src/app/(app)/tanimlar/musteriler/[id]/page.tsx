import { notFound, redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { collectMissingContractFields } from "@/lib/contract/fill";
import { MusteriKartiClient } from "./musteri-karti-client";

// Every sale needs this shape to satisfy ContractSaleInput (missing-field check).
const CONTRACT_SALE_INCLUDE = {
  company: {
    select: { name: true, address: true, contactPhones: true, contactEmails: true },
  },
  project: true,
  apartment: true,
  customer: true,
  agent: true,
  salesManager: { select: { name: true } },
  companyAuthority: { select: { name: true } },
  installments: { orderBy: { installmentNo: "asc" } },
  expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.SaleInclude;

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

export default async function MusteriKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

  const { id } = await params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      notes: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!customer || customer.companyId !== user.companyId) {
    notFound();
  }

  const [photoUrl, passportUrl, sales, topluTemplateCount, bundledContracts] =
    await Promise.all([
      safePresign(customer.photoKey),
      safePresign(customer.passportPdfKey),
      prisma.sale.findMany({
        where: { customerId: id, companyId: user.companyId },
        include: CONTRACT_SALE_INCLUDE,
        orderBy: [{ status: "asc" }, { contractDate: "asc" }],
      }),
      prisma.contractTemplate.count({
        where: { companyId: user.companyId, type: "TOPLU", isActive: true },
      }),
      prisma.generatedContract.findMany({
        where: { customerId: id },
        orderBy: { generatedAt: "desc" },
        select: {
          id: true,
          fileKey: true,
          fileName: true,
          generatedAt: true,
          generatedByName: true,
        },
      }),
    ]);

  // Checkbox options for the Toplu Sözleşme dialog: AKTIF sales pre-checked,
  // İPTAL shown but not pre-checked. missingFields drive the non-blocking warning.
  // agentId/agentName drive the top-level Emlakçı consistency check across the
  // CURRENTLY selected daireler (agentId = null when direct sale / no Acente).
  const bundledSales = sales.map((s) => {
    const hasAgent = s.salesChannel === "ACENTE_ILE" && s.agent != null;
    return {
      id: s.id,
      label: `${s.project.name} — Daire ${s.apartment.unitNo}`,
      isActive: s.status === "AKTIF",
      missingFields: collectMissingContractFields(s),
      agentId: hasAgent ? s.agent!.id : null,
      agentName: hasAgent ? s.agent!.firmName?.trim() || s.agent!.name : null,
    };
  });

  // Concise per-sale summary for the "Satış Bilgileri" table + header
  // "Daire Kartına Git" buttons on the customer card.
  const saleSummaries = sales.map((s) => ({
    id: s.id,
    apartmentId: s.apartment.id,
    unitNo: s.apartment.unitNo,
    projectName: s.project.name,
    salePriceEur: Number(s.salePriceEur),
    status: s.status,
  }));

  const bundledHistory = await Promise.all(
    bundledContracts.map(async (g) => ({
      id: g.id,
      fileName: g.fileName,
      generatedAt: g.generatedAt.toISOString(),
      generatedByName: g.generatedByName,
      downloadUrl: await safePresign(g.fileKey),
    }))
  );

  return (
    <MusteriKartiClient
      canEdit={user.role === "FINANS"}
      bundledSales={bundledSales}
      saleSummaries={saleSummaries}
      hasTopluTemplate={topluTemplateCount > 0}
      bundledHistory={bundledHistory}
      customer={{
        id: customer.id,
        name: customer.name,
        nationality: customer.nationality,
        dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.toISOString() : null,
        motherName: customer.motherName,
        fatherName: customer.fatherName,
        passportNo: customer.passportNo,
        passportCountry: customer.passportCountry,
        address: customer.address,
        phone: customer.phone,
        email: customer.email,
        hasPhoto: !!customer.photoKey,
        hasPassportPdf: !!customer.passportPdfKey,
      }}
      photoUrl={photoUrl}
      passportUrl={passportUrl}
      notes={customer.notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        createdByName: n.createdByName,
      }))}
    />
  );
}
