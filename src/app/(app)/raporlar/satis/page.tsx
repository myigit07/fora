import { requirePermissionPage } from "@/lib/guards";
import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default async function SatisRaporlariPage() {
  await requirePermissionPage("reports.view");
  return (
    <ReportPage
      view="satis"
      title="Satış Raporları"
      description="Proje ve dönem bazında satış performansına genel bakış."
    />
  );
}
