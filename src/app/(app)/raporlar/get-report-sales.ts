import { requirePermissionPage } from "@/lib/guards";
import { loadSalesForReports, type SaleForReports } from "@/lib/reports/sales-for-reports";

/**
 * Loader for the per-report routes (satis / tahsilat-alacak / acente-komisyon /
 * gerceklesen-tahsilat / satis-ekibi). The query + EUR conversion + ORTAK
 * distribution live in the single shared loader (src/lib/reports/sales-for-reports.ts,
 * also used by the dashboard, the WhatsApp bot and the agent pages). AKTIF sales.
 */
export async function getReportSales(): Promise<SaleForReports[]> {
  // Data-layer guard (`reports.view`): a role without it is redirected to its home
  // before any report data is loaded (the proxy is edge defense-in-depth only).
  const user = await requirePermissionPage("reports.view");
  return loadSalesForReports(user.companyId);
}
