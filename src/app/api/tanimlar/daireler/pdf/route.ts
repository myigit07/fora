import { NextRequest, NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { withPdfRenderSlot } from "@/lib/pdf/render-slot";
import { DaireListDocument } from "@/lib/pdf/daireler-document";
import { deriveDisplayStatus } from "@/lib/apartment-status";
import { auditDataAccess } from "@/lib/audit-access";

export async function GET(req: NextRequest) {
  const auth = await checkPermissionRoute("definitions.exportList");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) {
    return new NextResponse("projectId gereklidir.", { status: 400 });
  }

  const [company, project, apartments] = await Promise.all([
    prisma.company.findUnique({ where: { id: user.companyId } }),
    prisma.project.findUnique({ where: { id: projectId } }),
    // Firma kapsamı sorgunun kendisinde: başka firmanın projectId'si boş liste döner.
    prisma.apartment.findMany({
      where: { projectId, project: { companyId: user.companyId } },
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
  const buffer = await withPdfRenderSlot(() => renderToBuffer(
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
  ));
  if (buffer instanceof NextResponse) return buffer;

  await auditDataAccess(user, {
    action: "EXPORT",
    entityType: "PROJECT",
    kind: "daire-listesi-pdf",
    format: "pdf",
    entityId: project.id,
    entityName: project.name,
    rowCount: apartments.length,
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`daire-listesi-${project.name}.pdf`),
    },
  });
}
