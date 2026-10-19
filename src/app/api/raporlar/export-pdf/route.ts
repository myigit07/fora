import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
import { ensurePdfFontsReady } from "@/lib/pdf/fonts";
import { ReportPdfDocument } from "@/lib/pdf/report-pdf-document";
import { loadCompanyLogo } from "@/lib/pdf/company-logo";
import { withPdfRenderSlot } from "@/lib/pdf/render-slot";
import { checkRateLimit } from "@/lib/rate-limit";
import { auditDataAccess } from "@/lib/audit-access";
import { CHART_IMAGE_LIMITS, imageSizeError, readImageSize } from "@/lib/image-size";
import {
  REPORT_PDF_LIMITS,
  type ReportPdfModel,
  type ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";

/**
 * Reads the request body with a HARD byte cap while streaming — never buffers
 * more than `maxBytes` (a declared or undeclared oversize body is cut off as soon
 * as it crosses the cap). Returns null when over the cap.
 */
async function readBodyCapped(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Defensive validation of the untrusted client payload. The data is the user's
// own (already-visible) report content, but we still cap sizes and shapes — per
// object AND as a whole-document work budget — and check every chart image's
// declared dimensions BEFORE @react-pdf decodes it.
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
  let totalRows = 0;
  let totalCells = 0;
  let totalChartPixels = 0;
  for (const s of model.sections as ReportPdfSection[]) {
    if (typeof s.heading !== "string") return "Geçersiz bölüm başlığı.";
    if (s.chart) {
      chartCount += 1;
      const url = s.chart.pngDataUrl;
      if (typeof url !== "string" || !url.startsWith("data:image/png;base64,")) {
        return "Geçersiz grafik verisi.";
      }
      if (url.length > REPORT_PDF_LIMITS.maxChartChars) return "Grafik görseli çok büyük.";
      // Header-only check (no decode): a few-KB PNG can declare 50 000 × 50 000 px.
      const png = Buffer.from(url.slice("data:image/png;base64,".length), "base64");
      const sizeError = imageSizeError(png, CHART_IMAGE_LIMITS, "Grafik görseli");
      if (sizeError) return sizeError;
      const size = readImageSize(png)!;
      totalChartPixels += size.width * size.height;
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
      totalRows += s.table.rows.length;
      totalCells += s.table.rows.length * s.table.columns.length;
    }
  }
  if (chartCount > REPORT_PDF_LIMITS.maxCharts) return "Çok fazla grafik.";
  if (totalRows > REPORT_PDF_LIMITS.maxTotalRows || totalCells > REPORT_PDF_LIMITS.maxTotalCells) {
    return `Rapor çok büyük (en fazla ${REPORT_PDF_LIMITS.maxTotalRows} tablo satırı). Filtreyi daraltıp tekrar deneyin.`;
  }
  if (totalChartPixels > REPORT_PDF_LIMITS.maxTotalChartPixels) return "Grafik görselleri toplamda çok büyük.";

  const rawFilename = typeof b.filename === "string" ? b.filename : "rapor.pdf";
  // ASCII-safe filename for the Content-Disposition header.
  const filename =
    rawFilename.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80) || "rapor.pdf";
  return { model, filename };
}

export async function POST(req: Request) {
  const auth = await checkPermissionRoute("reports.export");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  // Each render blocks the shared process for up to a few seconds (see
  // REPORT_PDF_LIMITS) — cap how often one user can trigger it.
  try {
    checkRateLimit(`report-pdf:${user.id}`, { max: 10, windowMs: 5 * 60 * 1000 });
  } catch (e) {
    return new NextResponse((e as Error).message, { status: 429 });
  }

  let body: unknown;
  try {
    const text = await readBodyCapped(req, REPORT_PDF_LIMITS.maxTotalChars);
    if (text === null) {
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
  const logo = await loadCompanyLogo(company?.logoUrl ?? null);

  await ensurePdfFontsReady();
  const buffer = await withPdfRenderSlot(() =>
    renderToBuffer(ReportPdfDocument({ model, company: { name: company?.name ?? "", logo } }))
  );
  if (buffer instanceof NextResponse) return buffer;

  // The model is client-built: record only the report title (the report's name)
  // and its size — never table contents or the subtitle (filter labels/names).
  await auditDataAccess(user, {
    action: "EXPORT",
    entityType: "REPORT",
    kind: "rapor-pdf",
    format: "pdf",
    entityName: model.title.slice(0, 120),
    rowCount: model.sections.reduce((n, s) => n + (s.table?.rows.length ?? 0), 0),
    scope: { sections: model.sections.length },
  });

  return new NextResponse(buffer as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(filename),
      "Cache-Control": "no-store",
    },
  });
}
