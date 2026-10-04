import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { ReportPdfDocument } from "@/lib/pdf/report-pdf-document";
import type { LogoImage } from "@/lib/pdf/sozlesme-fisi-document";
import {
  REPORT_PDF_LIMITS,
  type ReportPdfModel,
  type ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";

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

// Defensive validation of the untrusted client payload. The data is the user's
// own (already-visible) report content, but we still cap sizes and shapes so a
// malformed/oversized POST can't exhaust the renderer.
function validateModel(body: unknown): { model: ReportPdfModel; filename: string } | string {
  if (typeof body !== "object" || body === null) return "Geçersiz istek.";
  const b = body as Record<string, unknown>;
  const model = b.model as ReportPdfModel | undefined;
  if (!model || typeof model.title !== "string" || !Array.isArray(model.sections)) {
    return "Geçersiz rapor modeli.";
  }
  if (model.sections.length > REPORT_PDF_LIMITS.maxSections) {
    return "Çok fazla bölüm.";
  }
  let chartCount = 0;
  for (const s of model.sections as ReportPdfSection[]) {
    if (typeof s.heading !== "string") return "Geçersiz bölüm başlığı.";
    if (s.chart) {
      chartCount += 1;
      const url = s.chart.pngDataUrl;
      if (typeof url !== "string" || !url.startsWith("data:image/png;base64,")) {
        return "Geçersiz grafik verisi.";
      }
      if (url.length > REPORT_PDF_LIMITS.maxChartChars) return "Grafik görseli çok büyük.";
      if (typeof s.chart.aspectRatio !== "number" || !(s.chart.aspectRatio > 0)) {
        return "Geçersiz grafik oranı.";
      }
    }
    if (s.pie) {
      if (!Array.isArray(s.pie.slices) || s.pie.slices.length > REPORT_PDF_LIMITS.maxPieSlices) {
        return "Geçersiz pasta grafiği.";
      }
      for (const slice of s.pie.slices) {
        if (
          !slice ||
          typeof slice.label !== "string" ||
          typeof slice.count !== "number" ||
          typeof slice.percent !== "number" ||
          typeof slice.color !== "string" ||
          !/^#[0-9a-fA-F]{3,8}$/.test(slice.color)
        ) {
          return "Geçersiz pasta dilimi.";
        }
      }
    }
    if (s.table) {
      if (!Array.isArray(s.table.columns) || s.table.columns.length > REPORT_PDF_LIMITS.maxColumns) {
        return "Geçersiz tablo sütunları.";
      }
      if (!Array.isArray(s.table.rows) || s.table.rows.length > REPORT_PDF_LIMITS.maxRowsPerTable) {
        return "Tablo çok fazla satır içeriyor.";
      }
    }
  }
  if (chartCount > REPORT_PDF_LIMITS.maxCharts) return "Çok fazla grafik.";

  const rawFilename = typeof b.filename === "string" ? b.filename : "rapor.pdf";
  // ASCII-safe filename for the Content-Disposition header.
  const filename =
    rawFilename.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80) || "rapor.pdf";
  return { model, filename };
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  // GEÇİCİ (2026-09-11): SATIS 403 kaldırıldı — SATIS şu an FINANS/YONETICI ile eşit
  // erişimli (kullanıcı kararı). KALICI hâlde SATIS burada 403 almalı:
  //   if (user.role === "SATIS") return new NextResponse("Forbidden", { status: 403 });
  // Kapsamlı rol/yetki yeniden yapılandırması planlanıyor — bkz. CLAUDE.md "Roles".

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > REPORT_PDF_LIMITS.maxTotalChars) {
      return new NextResponse("Rapor çok büyük.", { status: 413 });
    }
    body = JSON.parse(text);
  } catch {
    return new NextResponse("Geçersiz istek gövdesi.", { status: 400 });
  }

  const validated = validateModel(body);
  if (typeof validated === "string") {
    return new NextResponse(validated, { status: 400 });
  }
  const { model, filename } = validated;

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: { name: true, logoUrl: true },
  });
  const logo = await loadLogo(company?.logoUrl ?? null);

  await ensurePdfFontsReady();
  const buffer = await renderToBuffer(
    ReportPdfDocument({ model, company: { name: company?.name ?? "", logo } })
  );

  return new NextResponse(buffer as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(filename),
      "Cache-Control": "no-store",
    },
  });
}
