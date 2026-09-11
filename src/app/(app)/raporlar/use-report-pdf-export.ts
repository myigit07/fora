"use client";

import { useState } from "react";
import { toast } from "sonner";
import { downloadBlob } from "@/lib/download-blob";
import type { ReportPdfModel } from "@/lib/pdf/report-pdf-model";

// Shared PDF export hook for every report tab. The caller assembles the block
// model from its OWN already-filtered data (capturing any visible charts as PNGs
// via chart-to-png), and this hook POSTs it to the server route that renders the
// actual PDF (fonts are server-only) and downloads the result.
export function useReportPdfExport() {
  const [isExporting, setIsExporting] = useState(false);

  async function exportPdf(
    build: () => Promise<ReportPdfModel> | ReportPdfModel,
    filename: string
  ) {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const model = await build();
      const res = await fetch("/api/raporlar/export-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, filename }),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => "");
        throw new Error(msg || "PDF oluşturulamadı.");
      }
      const buf = await res.arrayBuffer();
      downloadBlob(buf, filename, "application/pdf");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "PDF oluşturulamadı.");
    } finally {
      setIsExporting(false);
    }
  }

  return { exportPdf, isExporting };
}
