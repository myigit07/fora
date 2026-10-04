import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import * as XLSX from "xlsx";
import { getCurrentUser } from "@/lib/session";
import {
  APARTMENT_HEADER_ROW,
  DAIRELER_SHEET,
} from "@/lib/excel/apartment-import-columns";

export async function GET() {
  const user = await getCurrentUser();
  // GEÇİCİ (2026-09-11): SATIS de şablon indirebilir (FINANS ile eşit yazma, kullanıcı
  // kararı); YONETICI salt-okunur engelli kalır. KALICI hâlde: user.role !== "FINANS".
  if (!user || (user.role !== "FINANS" && user.role !== "SATIS")) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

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
