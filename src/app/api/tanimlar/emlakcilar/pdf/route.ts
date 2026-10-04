import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { EmlakciListDocument } from "@/lib/pdf/emlakcilar-document";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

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
  const buffer = await renderToBuffer(
    EmlakciListDocument({
      data: {
        companyName: company.name,
        generatedAt: new Date(),
        agents,
      },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition("acente-listesi.pdf"),
    },
  });
}
