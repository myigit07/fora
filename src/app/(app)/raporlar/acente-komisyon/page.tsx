import { requirePermissionPage } from "@/lib/guards";
import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default async function AcenteKomisyonRaporlariPage() {
  await requirePermissionPage("reports.view");
  return (
    <ReportPage
      view="acente-komisyon"
      title="Acente & Komisyon Raporları"
      description="Acente performansı ve komisyon dağılımına genel bakış."
    />
  );
}
