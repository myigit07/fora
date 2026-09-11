"use client";

import { Download, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";

// Shared Excel + PDF export toolbar for every report tab. Excel is synchronous
// (client-side workbook); PDF is async (round-trips to the server route), so it
// shows a pending label and disables while generating.
export function ExportButtons({
  onExcel,
  onPdf,
  isPdfLoading = false,
}: {
  onExcel: () => void;
  onPdf: () => void;
  isPdfLoading?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={onExcel}>
        <Download className="h-4 w-4" />
        Excel&apos;e Aktar
      </Button>
      <Button variant="outline" onClick={onPdf} disabled={isPdfLoading}>
        <FileDown className="h-4 w-4" />
        {isPdfLoading ? "PDF Hazırlanıyor…" : "PDF'e Aktar"}
      </Button>
    </div>
  );
}
