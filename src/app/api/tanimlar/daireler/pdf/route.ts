import { NextRequest, NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { DaireListDocument } from "@/lib/pdf/daireler-document";
import { deriveDisplayStatus } from "@/lib/apartment-status";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return new NextResponse("projectId gereklidir.", { status: 400 });
  }

  const [company, project, apartments] = await Promise.all([
    prisma.company.findUnique({ where: { id: user.companyId } }),
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.apartment.findMany({
      where: { projectId },
      select: {
        unitNo: true,
        floor: true,
        type: true,
        orientation: true,
        areaM2: true,
        listPrice: true,
        listPriceCurrency: true,
        status: true,
        // "Durum" ham status'tan DEĞİL, aktif satış varlığından türetilir —
        // ekran listesi (daireler/page.tsx) ile aynı sorgu + deriveDisplayStatus.
        sales: { where: { status: "AKTIF" }, select: { id: true }, take: 1 },
      },
      orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
    }),
  ]);

  if (!company || !project || project.companyId !== user.companyId) {
    return new NextResponse("Not found", { status: 404 });
  }

  await ensurePdfFontsReady();
  const buffer = await renderToBuffer(
    DaireListDocument({
      data: {
        companyName: company.name,
        projectName: project.name,
        generatedAt: new Date(),
        apartments: apartments.map(({ sales, ...a }) => ({
          ...a,
          areaM2: a.areaM2.toString(),
          listPrice: a.listPrice !== null ? Number(a.listPrice) : null,
          status: deriveDisplayStatus({ status: a.status, hasActiveSale: sales.length > 0 }),
        })),
      },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`daire-listesi-${project.name}.pdf`),
    },
  });
}
