import { requirePermissionPage } from "@/lib/guards";
import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default async function GerceklesenTahsilatRaporuPage() {
  await requirePermissionPage("reports.view");
  return (
    <ReportPage
      view="gerceklesen-tahsilat"
      title="Gerçekleşen Tahsilat Raporu"
      description="Dönemsel gerçekleşen tahsilatlara genel bakış."
    />
  );
}
