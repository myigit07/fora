import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { computeInstallmentStatuses } from "@/lib/installment-status";
import {
  ContractFisiDocument,
  type LogoImage,
} from "@/lib/pdf/sozlesme-fisi-document";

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
// contract totals). Company-scoped like the per-sale route; never includes any
// commission data (mirrors the per-sale document's rule).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;
  const contract = await prisma.contract.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      company: { select: { name: true, logoUrl: true } },
      customers: {
        orderBy: { sortOrder: "asc" },
        select: { customer: { select: { name: true, nationality: true } } },
      },
      // ORTAK-mode contract-level shared installment plan (empty for DAIRE_BAZLI).
      installments: { orderBy: { installmentNo: "asc" } },
      sales: {
        orderBy: { createdAt: "asc" },
        include: {
          project: { select: { name: true } },
          apartment: { select: { unitNo: true, type: true } },
          installments: { orderBy: { installmentNo: "asc" } },
          collections: { select: { amountEur: true } },
        },
      },
    },
  });
  if (!contract) return new NextResponse("Not found", { status: 404 });

  const apartments = contract.sales.map((s) => {
    const salePriceEur = Number(s.salePriceEur);
    const collected = s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0);
    const statuses = computeInstallmentStatuses(
      s.installments.map((i) => ({ id: i.id, dueDate: i.dueDate, amountEur: Number(i.amountEur) })),
      collected
    );
    return {
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
      type: s.apartment.type,
      salePriceEur,
      collected,
      remaining: salePriceEur - collected,
      status: s.status,
      installments: s.installments.map((i) => ({
        installmentNo: i.installmentNo,
        dueDate: i.dueDate,
        amountEur: Number(i.amountEur),
        status: statuses[i.id],
      })),
    };
  });

  const totals = apartments.reduce(
    (acc, a) => ({
      sale: acc.sale + a.salePriceEur,
      collected: acc.collected + a.collected,
      remaining: acc.remaining + a.remaining,
    }),
    { sale: 0, collected: 0, remaining: 0 }
  );

  const logo = await loadLogo(contract.company.logoUrl);

  const buffer = await renderToBuffer(
    ContractFisiDocument({
      data: {
        company: { name: contract.company.name, logo },
        contractNumber: contract.contractNumber,
        contractDate: contract.contractDate,
        paymentEntryMode: contract.paymentEntryMode,
        buyers: contract.customers.map((c) => ({
          name: c.customer.name,
          nationality: c.customer.nationality,
        })),
        apartments,
        totals,
        sharedInstallments: contract.installments.map((inst) => ({
          no: inst.installmentNo,
          dueDate: inst.dueDate,
          amountEur: Number(inst.amountEur),
        })),
        generatedAt: new Date(),
      },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="musteri-fisi-${contract.contractNumber}.pdf"`,
    },
  });
}
