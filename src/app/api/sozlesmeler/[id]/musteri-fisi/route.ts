import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { computeInstallmentAllocations } from "@/lib/installment-status";
import {
  ContractFisiDocument,
  type LogoImage,
} from "@/lib/pdf/sozlesme-fisi-document";
import { formatContractRateInfo } from "@/lib/money";

async function loadLogo(logoUrl: string | null): Promise<LogoImage> {
  const dataUriMatch = logoUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (dataUriMatch) {
    const format = dataUriMatch[1] === "png" ? "png" : "jpg";
    return { data: Buffer.from(dataUriMatch[2], "base64"), format };
  }
  try {
    const data = await readFile(path.join(process.cwd(), "public", "fora-logo.png"));
    return { data, format: "png" };
  } catch {
    return null;
  }
}

// Unified contract-level Müşteri Bilgilendirme Formu (all apartments + buyers +
// contract totals). Company-scoped like the per-sale route; NEVER includes any
// commission data — the document is downloadable by the SATIS role, which must
// never see commission (mirrors the legacy per-sale document's rule + the
// project-wide "Müşteri Fişi never shows commission" invariant).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await checkPermissionRoute("contract.musteriFisi");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const { id } = await params;
  const contract = await prisma.contract.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      company: { select: { name: true, logoUrl: true } },
      customers: {
        orderBy: { sortOrder: "asc" },
        select: {
          customer: { select: { name: true } },
        },
      },
      // ORTAK-mode contract-level shared installment plan (empty for DAIRE_BAZLI).
      installments: { orderBy: { installmentNo: "asc" } },
      // ORTAK-mode contract-level shared collections (empty for DAIRE_BAZLI —
      // those live per-sale below). Fixes the earlier gap where ORTAK collections
      // (attached to the Contract, not the Sale) were never read.
      collections: { orderBy: { collectionDate: "asc" } },
      sales: {
        orderBy: { createdAt: "asc" },
        include: {
          project: { select: { name: true } },
          apartment: {
            select: {
              unitNo: true,
              type: true,
              floor: true,
              areaM2: true,
              orientation: true,
            },
          },
          installments: { orderBy: { installmentNo: "asc" } },
          collections: { orderBy: { collectionDate: "asc" } },
          extraWorksCollections: { select: { contractAmount: true } },
        },
      },
    },
  });
  if (!contract) return new NextResponse("Not found", { status: 404 });

  const isOrtak = contract.paymentEntryMode === "ORTAK";

  // ORTAK: one shared collection list on the Contract. DAIRE_BAZLI: each daire has
  // its own. The shared total drives the ORTAK contract-level tahsilat figures.
  // Borçtan düşen tutar (sözleşme para birimi).
  const sharedCollected = contract.collections.reduce(
    (sum, c) => sum + Number(c.contractAmount),
    0
  );
  const sharedAlloc = computeInstallmentAllocations(
    contract.installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      amountEur: Number(i.amount),
      installmentNo: i.installmentNo,
    })),
    sharedCollected
  );

  const apartments = contract.sales.map((s) => {
    const salePriceEur = Number(s.salePrice);
    const penaltyEur =
      s.deliveryDelayPenalty != null ? Number(s.deliveryDelayPenalty) : 0;
    const extraWorksAmountEur = Number(s.extraWorksAmount);
    // Per-daire collected only meaningful for DAIRE_BAZLI (ORTAK collections are
    // shared on the Contract, not attributable to one daire).
    const collected = s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);
    const extraWorksCollected = s.extraWorksCollections.reduce(
      (sum, c) => sum + Number(c.contractAmount),
      0
    );
    const alloc = computeInstallmentAllocations(
      s.installments.map((i) => ({
        id: i.id,
        dueDate: i.dueDate,
        amountEur: Number(i.amount),
        installmentNo: i.installmentNo,
      })),
      collected
    );
    return {
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
      type: s.apartment.type,
      floor: s.apartment.floor,
      areaM2: s.apartment.areaM2.toString(),
      orientation: s.apartment.orientation,
      status: s.status,
      salePriceEur,
      penaltyEur,
      extraWorksAmountEur,
      extraWorksCollected,
      extraWorksRemaining: extraWorksAmountEur - extraWorksCollected,
      collected,
      remaining: Math.max(0, salePriceEur - collected),
      overpayment: alloc.totalOverpayment,
      installments: s.installments.map((i) => ({
        installmentNo: i.installmentNo,
        dueDate: i.dueDate,
        amountEur: Number(i.amount),
        remaining: alloc.byId[i.id]?.remaining ?? Number(i.amount),
        status: alloc.byId[i.id]?.status ?? "BEKLIYOR",
      })),
      collections: s.collections.map((c) => ({
        collectionDate: c.collectionDate,
        amountEur: Number(c.amountEur),
        contractAmount: Number(c.contractAmount),
        originalAmount: Number(c.originalAmount),
        originalCurrency: c.originalCurrency,
        exchangeRate: c.exchangeRate != null ? Number(c.exchangeRate) : null,
        exchangeRateType: c.exchangeRateType,
        paymentMethod: c.paymentMethod as "BANKA" | "NAKIT",
      })),
    };
  });

  // Contract-wide totals. For DAIRE_BAZLI, collected = Σ per-daire; for ORTAK,
  // collected = the shared list total (per-daire collected is 0 there).
  const saleTotal = apartments.reduce((sum, a) => sum + a.salePriceEur, 0);
  const collectedTotal = isOrtak
    ? sharedCollected
    : apartments.reduce((sum, a) => sum + a.collected, 0);
  const totals = {
    sale: saleTotal,
    penalty: apartments.reduce((sum, a) => sum + a.penaltyEur, 0),
    extraWorks: apartments.reduce((sum, a) => sum + a.extraWorksAmountEur, 0),
    collected: collectedTotal,
    remaining: Math.max(0, saleTotal - collectedTotal),
  };

  const logo = await loadLogo(contract.company.logoUrl);

  await ensurePdfFontsReady();
  const buffer = await renderToBuffer(
    ContractFisiDocument({
      data: {
        company: { name: contract.company.name, logo },
        contractNumber: contract.contractNumber,
        contractDate: contract.contractDate,
        paymentEntryMode: contract.paymentEntryMode,
        currency: contract.currency,
        eurRate: Number(contract.eurRate),
        rateInfo: formatContractRateInfo(
          Number(contract.eurRate),
          contract.currency,
          contract.rateSource,
          contract.rateDate
        ),
        buyers: contract.customers.map((c) => ({ name: c.customer.name })),
        apartments,
        totals,
        sharedInstallments: contract.installments.map((inst) => ({
          no: inst.installmentNo,
          dueDate: inst.dueDate,
          amountEur: Number(inst.amount),
          remaining: sharedAlloc.byId[inst.id]?.remaining ?? Number(inst.amount),
          status: sharedAlloc.byId[inst.id]?.status ?? "BEKLIYOR",
        })),
        sharedOverpayment: isOrtak ? sharedAlloc.totalOverpayment : 0,
        sharedCollections: contract.collections.map((c) => ({
          collectionDate: c.collectionDate,
          amountEur: Number(c.amountEur),
          contractAmount: Number(c.contractAmount),
          originalAmount: Number(c.originalAmount),
          originalCurrency: c.originalCurrency,
          exchangeRate: c.exchangeRate != null ? Number(c.exchangeRate) : null,
        exchangeRateType: c.exchangeRateType,
          paymentMethod: c.paymentMethod as "BANKA" | "NAKIT",
        })),
        generatedAt: new Date(),
      },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`musteri-fisi-${contract.contractNumber}.pdf`),
    },
  });
}
