import { requirePermissionPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { loadSalesForReports } from "@/lib/reports/sales-for-reports";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  // Dashboard surfaces revenue/commission via the SAME aggregation code paths as
  // Raporlar (tek yükleyici loadSalesForReports + computeDashboardTotals), which
  // SATIS must never see (`dashboard.view`). The proxy also bounces SATIS off "/",
  // but this per-page check is the authoritative block; it runs before any query.
  const user = await requirePermissionPage("dashboard.view");

  const [sales, projects] = await Promise.all([
    // Genel Bakış iptalleri de sayar (İptal Edilen kartı) → tüm durumlar; KPI'lar
    // istemcide AKTIF'e süzülür. EUR çevirisi yükleyicide (sözleşme kuru / gerçek EUR).
    loadSalesForReports(user.companyId, {}),
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return <DashboardClient sales={sales} projects={projects} />;
}
