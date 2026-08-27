import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default function SatisRaporlariPage() {
  return (
    <ReportPage
      view="satis"
      title="Satış Raporları"
      description="Proje ve dönem bazında satış performansına genel bakış."
    />
  );
}
