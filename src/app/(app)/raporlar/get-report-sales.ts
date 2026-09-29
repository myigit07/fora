import { requireNonSatisPage } from "@/lib/guards";
import { loadSalesForReports, type SaleForReports } from "@/lib/reports/sales-for-reports";

/**
 * Loader for the per-report routes (satis / tahsilat-alacak / acente-komisyon /
 * gerceklesen-tahsilat / satis-ekibi). The query + EUR conversion + ORTAK
 * distribution live in the single shared loader (src/lib/reports/sales-for-reports.ts,
 * also used by the dashboard, the WhatsApp bot and the agent pages). AKTIF sales.
 */
export async function getReportSales(): Promise<SaleForReports[]> {
  // Data-layer guard: SATIS bounced to /musteri-fisi before any report data
  // is loaded (authoritative block; middleware is edge defense-in-depth only).
  const user = await requireNonSatisPage();
  return loadSalesForReports(user.companyId);
}
