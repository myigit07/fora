import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { computeInstallmentStatuses } from "@/lib/installment-status";
import { MusteriFisiDocument, type LogoImage } from "@/lib/pdf/musteri-fisi-document";

async function loadLogo(logoUrl: string | null): Promise<LogoImage> {
  // Uploaded logos are stored as data URIs on the Company row (see
  // uploadCompanyLogo in tanimlar/firma-ayarlari/actions.ts) — decode
  // directly instead of hitting the filesystem.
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

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { id } = await params;
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      company: true,
      project: true,
      apartment: true,
      // v2/Faz 3: the buyer is the contract's first buyer (Sale.customer removed).
      contract: {
        select: {
          customers: {
            orderBy: { sortOrder: "asc" },
            take: 1,
            select: { customer: { select: { name: true, nationality: true } } },
          },
        },
      },
      installments: { orderBy: { installmentNo: "asc" } },
      collections: { orderBy: { collectionDate: "asc" } },
      extraWorksCollections: true,
    },
  });

  if (!sale || sale.companyId !== user.companyId) {
    return new NextResponse("Not found", { status: 404 });
  }

  const totalCollected = sale.collections.reduce(
    (sum, c) => sum + Number(c.amountEur),
    0
  );
  const salePriceEur = Number(sale.salePriceEur);
  const remainingBalance = salePriceEur - totalCollected;

  const installmentStatuses = computeInstallmentStatuses(
    sale.installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      amountEur: Number(i.amountEur),
    })),
    totalCollected
  );
  const overdueAmount = sale.installments
    .filter((i) => installmentStatuses[i.id] === "GECIKMIS")
    .reduce((sum, i) => sum + Number(i.amountEur), 0);

  const extraWorksAmountEur = Number(sale.extraWorksAmountEur);
  const extraWorksCollected = sale.extraWorksCollections.reduce(
    (sum, c) => sum + Number(c.amountEur),
    0
  );
  const extraWorksRemaining = extraWorksAmountEur - extraWorksCollected;

  const logo = await loadLogo(sale.company.logoUrl);

  const buffer = await renderToBuffer(
    MusteriFisiDocument({
      data: {
        company: { name: sale.company.name, logo },
        project: { name: sale.project.name },
        apartment: {
          unitNo: sale.apartment.unitNo,
          type: sale.apartment.type,
          floor: sale.apartment.floor,
          areaM2: sale.apartment.areaM2.toString(),
          orientation: sale.apartment.orientation,
        },
        customer: {
          name: sale.contract?.customers[0]?.customer.name ?? "",
          nationality: sale.contract?.customers[0]?.customer.nationality ?? null,
        },
        contractDate: sale.contractDate,
        listPriceEur: sale.listPriceEur.toString(),
        companyDiscountEur: sale.companyDiscountEur.toString(),
        agentCommissionDiscountEur: sale.agentCommissionDiscountEur.toString(),
        salePriceEur: sale.salePriceEur.toString(),
        installments: sale.installments.map((i) => ({
          installmentNo: i.installmentNo,
          dueDate: i.dueDate,
          amountEur: i.amountEur.toString(),
          status: installmentStatuses[i.id],
        })),
        collections: sale.collections.map((c) => ({
          collectionDate: c.collectionDate,
          amountEur: c.amountEur.toString(),
          originalAmount: c.originalAmount.toString(),
          originalCurrency: c.originalCurrency,
          paymentMethod: c.paymentMethod,
        })),
        totalCollected,
        remainingBalance,
        overdueAmount,
        extraWorksAmountEur,
        extraWorksCollected,
        extraWorksRemaining,
        generatedAt: new Date(),
      },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="musteri-fisi-${sale.apartment.unitNo}.pdf"`,
    },
  });
}
