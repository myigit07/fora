import { NextRequest, NextResponse } from "next/server";
import { contentDisposition } from "@/lib/http/content-disposition";
import * as XLSX from "xlsx";
import { checkPermissionRoute } from "@/lib/guards";
import { fetchFilteredSales } from "@/lib/sale-filters";
import { sanitizeRow } from "@/lib/excel/sanitize-cell";
import { derivePricing, toPricingSource } from "@/lib/contract/pricing";
import { toEur } from "@/lib/money";
import { auditDataAccess, exportScope } from "@/lib/audit-access";

// Oranlar Excel'de yüzde olarak (ör. 12,5) — 2 ondalığa yuvarlı.
function toPercent(ratio: number): number {
  return Math.round(ratio * 10000) / 100;
}

export async function GET(req: NextRequest) {
  const auth = await checkPermissionRoute("sale.exportExcel");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const sp = req.nextUrl.searchParams;
  const sales = await fetchFilteredSales(user.companyId, {
    projectId: sp.get("projectId") ?? undefined,
    agentId: sp.get("agentId") ?? undefined,
    type: sp.get("type") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    customer: sp.get("customer") ?? undefined,
    unitNo: sp.get("unitNo") ?? undefined,
    showCancelled: sp.get("showCancelled") ?? undefined,
    percentRange: sp.get("percentRange") ?? undefined,
    sozlesmeNo: sp.get("sozlesmeNo") ?? undefined,
    salesRep: sp.get("salesRep") ?? undefined,
    minTutar: sp.get("minTutar") ?? undefined,
    maxTutar: sp.get("maxTutar") ?? undefined,
  });

  const rows = sales.map((s) => {
    // Komisyon (ve ondan türeyen Baz/Net İndirim) yalnız ACENTE_ILE satışında sayılır.
    const source = toPricingSource(s);
    const derived = derivePricing(source);
    // Çoklu para birimi: tutar sütunları EUR KARŞILIĞI (sözleşme kuruyla; satış
    // fiyatı daire payı kuruş-tam) → sütunlar toplanabilir. Sözleşme birimindeki
    // satış fiyatı ayrı "Sözleşme Para Birimi Tutarı" sütununda. EUR'da kur 1 → aynı.
    const eur = (v: number) => toEur(v, s.eurRate);
    return sanitizeRow({
      Proje: s.projectName,
      Müşteri: s.customerName,
      "Güncel Satış Temsilcisi": s.currentSalesRepNames ?? "-",
      "Daire No": s.unitNo,
      Tip: s.type,
      Kat: s.floor,
      "Sözleşme Tarihi": s.contractDate.toLocaleDateString("tr-TR"),
      "Liste Fiyatı (Brüt)": eur(s.listPriceGrossEur),
      "Liste Fiyatı (Net)": eur(s.listPriceNetEur),
      "Satış Fiyatı": s.salePriceInEur,
      "Para Birimi": s.currency,
      "Sözleşme Para Birimi Tutarı": s.salePriceEur,
      "Komisyon Tutarı": eur(source.commissionAmountEur),
      "Baz Fiyat": eur(derived.basePriceEur),
      "Brüt İndirim Tutarı": eur(derived.grossDiscount.tutar),
      "Brüt İndirim Oranı (%)": toPercent(derived.grossDiscount.oran),
      "Net İndirim Tutarı": eur(derived.netDiscount.tutar),
      "Net İndirim Oranı (%)": toPercent(derived.netDiscount.oran),
      "Tahsilat %": s.collectedPercent,
      "Kalan Borç": eur(s.salePriceEur - s.collected),
      Durum: s.status === "AKTIF" ? "Aktif" : "İptal",
    });
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Satışlar");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  await auditDataAccess(user, {
    action: "EXPORT",
    entityType: "SALE",
    kind: "satislar-excel",
    format: "xlsx",
    rowCount: rows.length,
    scope: exportScope(
      (k) => sp.get(k),
      ["projectId", "agentId", "type", "from", "to", "unitNo", "showCancelled", "percentRange", "sozlesmeNo", "salesRep", "minTutar", "maxTutar"],
      ["customer"]
    ),
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition("satislar.xlsx"),
    },
  });
}
