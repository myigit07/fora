import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import * as XLSX from "xlsx";
import { checkPermissionRoute } from "@/lib/guards";
import {
  APARTMENT_HEADER_ROW,
  DAIRELER_SHEET,
} from "@/lib/excel/apartment-import-columns";

export async function GET() {
  const auth = await checkPermissionRoute("definitions.import");
  if ("response" in auth) return auth.response;

  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([APARTMENT_HEADER_ROW]);
  XLSX.utils.book_append_sheet(wb, sheet, DAIRELER_SHEET);

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition("daire-sablonu.xlsx"),
    },
  });
}
