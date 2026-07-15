import * as XLSX from "xlsx";
import { sanitizeRow } from "./sanitize-cell";

export function downloadWorkbook(
  sheets: { name: string; rows: Record<string, string | number>[] }[],
  filename: string
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows.map(sanitizeRow));
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}
