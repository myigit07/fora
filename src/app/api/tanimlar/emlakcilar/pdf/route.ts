import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { withPdfRenderSlot } from "@/lib/pdf/render-slot";
import { EmlakciListDocument } from "@/lib/pdf/emlakcilar-document";
import { auditDataAccess } from "@/lib/audit-access";

export async function GET() {
  const auth = await checkPermissionRoute("definitions.exportList");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const [company, agents] = await Promise.all([
    prisma.company.findUnique({ where: { id: user.companyId } }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: { name: true, firmName: true, phone: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);

  if (!company) {
    return new NextResponse("Not found", { status: 404 });
  }

  await ensurePdfFontsReady();
  const buffer = await withPdfRenderSlot(() => renderToBuffer(
    EmlakciListDocument({
      data: {
        companyName: company.name,
        generatedAt: new Date(),
        agents,
      },
    })
  ));
  if (buffer instanceof NextResponse) return buffer;

  await auditDataAccess(user, {
    action: "EXPORT",
    entityType: "AGENT",
    kind: "acente-listesi-pdf",
    format: "pdf",
    rowCount: agents.length,
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition("acente-listesi.pdf"),
    },
  });
}
