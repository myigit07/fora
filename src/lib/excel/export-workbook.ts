import * as XLSX from "xlsx-js-style";
import PizZip from "pizzip";
import { sanitizeRow } from "./sanitize-cell";
import { downloadBlob } from "@/lib/download-blob";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Excel number format for money columns: thousands-separated, 2 decimals, "€"
// suffix. The cell stays a REAL number (t:"n") — only the display format changes,
// so SUM/formulas keep working in Excel.
const CURRENCY_FMT = '#,##0.00" €"';
// Sözleşme para birimindeki tutarlar (birim ayrı "Para Birimi" sütununda) — € eki yok.
const NUMBER_FMT = "#,##0.00";

const HEADER_FILL = "1F2A44"; // dark navy header band
const HEADER_FONT = "FFFFFF";
const BORDER_RGB = "D0D5DD"; // hairline grey

const thinBorder = {
  top: { style: "thin", color: { rgb: BORDER_RGB } },
  bottom: { style: "thin", color: { rgb: BORDER_RGB } },
  left: { style: "thin", color: { rgb: BORDER_RGB } },
  right: { style: "thin", color: { rgb: BORDER_RGB } },
} as const;

// Freeze the top (header) row. xlsx-js-style / SheetJS community can't WRITE
// freeze panes, so inject the <pane> into each worksheet XML after write.
const FREEZE_PANE =
  '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
  '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>';

export type ExportSheet = {
  name: string;
  rows: Record<string, string | number>[];
  // Header names whose cells hold money — formatted with CURRENCY_FMT and
  // right-aligned. Values must already be numbers (kept numeric).
  currencyColumns?: string[];
  // Sözleşme para birimindeki tutar sütunları: sayı biçimi (#,##0.00, € eki YOK) +
  // sağa hizalı. Birim aynı satırdaki "Para Birimi" sütunundadır.
  numberColumns?: string[];
};

// Rough on-screen display width of a value (chars), for column auto-sizing.
function displayWidth(value: string | number, isCurrency: boolean): number {
  if (isCurrency && typeof value === "number") {
    const intLen = String(Math.round(Math.abs(value))).length;
    const separators = Math.floor((intLen - 1) / 3);
    return intLen + separators + 5; // ",00 €" + space
  }
  return String(value ?? "").length;
}

function buildStyledSheet(sheet: ExportSheet): XLSX.WorkSheet {
  const rows = sheet.rows.map(sanitizeRow);
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const currencySet = new Set(sheet.currencyColumns ?? []);
  const numberSet = new Set(sheet.numberColumns ?? []);
  const ws = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");

  for (let C = range.s.c; C <= range.e.c; C++) {
    const header = headers[C] ?? "";
    const isCurrency = currencySet.has(header);
    const isNumber = numberSet.has(header);

    // Header cell (row 0): bold white on navy, centered, bordered.
    const hCell = ws[XLSX.utils.encode_cell({ r: 0, c: C })];
    if (hCell) {
      hCell.s = {
        font: { bold: true, color: { rgb: HEADER_FONT }, sz: 11 },
        fill: { fgColor: { rgb: HEADER_FILL } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: thinBorder,
      };
    }

    // Data cells: hairline borders; currency → numeric format + right align.
    for (let R = 1; R <= range.e.r; R++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
      if (!cell) continue;
      cell.s = {
        border: thinBorder,
        alignment: {
          vertical: "center",
          horizontal: isCurrency || isNumber ? "right" : "left",
        },
      };
      if (isCurrency && cell.t === "n") {
        cell.z = CURRENCY_FMT;
      } else if (isNumber && cell.t === "n") {
        cell.z = NUMBER_FMT;
      }
    }
  }

  // Auto-size columns to the widest cell (header or data), padded and capped.
  ws["!cols"] = headers.map((h) => {
    const isCurrency = currencySet.has(h) || numberSet.has(h);
    let max = h.length;
    for (const row of rows) {
      max = Math.max(max, displayWidth(row[h], isCurrency));
    }
    return { wch: Math.min(Math.max(max + 2, 10), 60) };
  });

  return ws;
}

export function downloadWorkbook(sheets: ExportSheet[], filename: string) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    XLSX.utils.book_append_sheet(wb, buildStyledSheet(sheet), sheet.name.slice(0, 31));
  }

  // Write to an in-memory buffer, then inject freeze panes via pizzip (SheetJS
  // can't write them), then hand the final bytes to the mobile-safe downloader.
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  const zip = new PizZip(buf);
  for (const name of Object.keys(zip.files)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
    const xml = zip.file(name)!.asText();
    const frozen = xml.replace(
      /<sheetView([^>]*?)\/>/,
      `<sheetView$1>${FREEZE_PANE}</sheetView>`
    );
    if (frozen !== xml) zip.file(name, frozen);
  }
  const out = zip.generate({ type: "arraybuffer" }) as ArrayBuffer;
  downloadBlob(out, filename, XLSX_MIME);
}
