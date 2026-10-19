import { notFound } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { languageAvailability } from "@/lib/contract/language";
import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { sensitiveFileLink } from "@/lib/file-links";
import { collectMissingContractFields } from "@/lib/contract/fill";
import { customerIsBuyer } from "@/lib/customer-sales-where";
import { MusteriKartiClient } from "./musteri-karti-client";
import { toEur } from "@/lib/money";

// Every sale needs this shape to satisfy ContractSaleInput (missing-field check).
const CONTRACT_SALE_INCLUDE = {
  company: {
    select: { name: true, address: true, contactPhones: true, contactEmails: true },
  },
  project: true,
  apartment: true,
  agent: true,
  companyAuthority: { select: { name: true } },
  installments: { orderBy: { installmentNo: "asc" } },
  expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  // v2: buyers are contract-level (ContractCustomer), applied uniformly to every
  // daire. Ownership % is read from the parent contract's buyer list.
  contract: {
    select: {
      // Çoklu para birimi: satış tutarları sözleşme biriminde (+ EUR parantezi).
      currency: true,
      eurRate: true,
      customers: {
        orderBy: { sortOrder: "asc" },
        // Full detail: singular alici_* tags come from the first buyer (v2).
        select: {
          customerId: true,
          sortOrder: true,
          ownershipPercent: true,
          customer: {
            select: {
              name: true,
              nationality: true,
              passportNo: true,
              motherName: true,
              fatherName: true,
              address: true,
              phone: true,
              email: true,
            },
          },
        },
      },
    },
  },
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
  const user = await requirePermissionPage("customer.view");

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

  const [photoUrl, passportUrl, sales, topluTemplates, bundledContracts] =
    await Promise.all([
      safePresign(customer.photoKey),
      // The passport has its own permission key; it is never presigned here — the
      // link goes through the audited /api/dosyalar route.
      can(user.role, "customer.passport.download") && customer.passportPdfKey
        ? Promise.resolve(sensitiveFileLink("pasaport", customer.id))
        : Promise.resolve(null),
      // Every sale this customer is a BUYER on — primary OR co-buyer (SaleCustomer).
      prisma.sale.findMany({
        where: { companyId: user.companyId, ...customerIsBuyer(id) },
        include: CONTRACT_SALE_INCLUDE,
        orderBy: [{ status: "asc" }, { contractDate: "asc" }],
      }),
      // Active TOPLU templates by language → the dialog's language picker.
      prisma.contractTemplate.findMany({
        where: { companyId: user.companyId, type: "TOPLU", isActive: true },
        select: { language: true },
      }),
      prisma.generatedContract.findMany({
        where: { customerId: id },
        orderBy: { generatedAt: "desc" },
        select: {
          id: true,
          fileName: true,
          generatedAt: true,
          generatedByName: true,
          language: true,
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
  const saleSummaries = sales.map((s) => {
    // v2: buyers/ownership are contract-level (uniform across the contract's daires).
    const links = s.contract?.customers ?? [];
    const buyerCount = links.length;
    const link = links.find((b) => b.customerId === id);
    const evenSplit = buyerCount > 0 ? Math.round((100 / buyerCount) * 100) / 100 : 100;
    // This customer's ownership share on this contract (explicit, else even split;
    // legacy sales with no contract buyers → sole owner = 100).
    const ownershipPercent =
      buyerCount === 0
        ? 100
        : link?.ownershipPercent != null
          ? Number(link.ownershipPercent)
          : evenSplit;
    return {
      id: s.id,
      apartmentId: s.apartment.id,
      unitNo: s.apartment.unitNo,
      projectName: s.project.name,
      salePriceEur: Number(s.salePrice),
      currency: s.contract?.currency ?? "EUR",
      salePriceInEur: toEur(Number(s.salePrice), s.contract ? Number(s.contract.eurRate) : 1),
      status: s.status,
      // v2: co-owned when the contract has 2+ buyers (no user-facing "primary").
      isCoOwned: buyerCount > 1,
      ownershipPercent,
    };
  });

  const canDownloadContract = can(user.role, "contract.download");
  const bundledHistory = await Promise.all(
    bundledContracts.map(async (g) => ({
      id: g.id,
      fileName: g.fileName,
      generatedAt: g.generatedAt.toISOString(),
      generatedByName: g.generatedByName,
      language: g.language,
      downloadUrl: canDownloadContract ? sensitiveFileLink("uretilen-sozlesme", g.id) : null,
    }))
  );

  return (
    <MusteriKartiClient
      canEdit={can(user.role, "customer.write")}
      canNote={can(user.role, "note.add")}
      canWord={can(user.role, "contract.word.generate")}
      canOpenCompany={can(user.role, "company.view")}
      bundledSales={bundledSales}
      saleSummaries={saleSummaries}
      topluLanguages={languageAvailability(topluTemplates.map((t) => t.language))}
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
