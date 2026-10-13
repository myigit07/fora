import { requirePermissionPage } from "@/lib/guards";
import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default async function SatisEkibiRaporuPage() {
  await requirePermissionPage("reports.view");
  return (
    <ReportPage
      view="satis-ekibi"
      title="Satış Ekibi Raporu"
      description="Satış ekibi bazında performansa genel bakış."
    />
  );
}
