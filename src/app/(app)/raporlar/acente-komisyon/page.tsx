import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default function AcenteKomisyonRaporlariPage() {
  return (
    <ReportPage
      view="acente-komisyon"
      title="Acente & Komisyon Raporları"
      description="Acente performansı ve komisyon dağılımına genel bakış."
    />
  );
}
