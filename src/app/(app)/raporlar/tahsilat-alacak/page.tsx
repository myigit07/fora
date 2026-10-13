import { requirePermissionPage } from "@/lib/guards";
import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default async function TahsilatAlacakRaporlariPage() {
  await requirePermissionPage("reports.view");
  return (
    <ReportPage
      view="tahsilat-alacak"
      title="Tahsilat & Alacak Raporları"
      description="Tahsilat ve kalan alacak analizlerine genel bakış."
    />
  );
}
