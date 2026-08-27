import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default function SatisEkibiRaporuPage() {
  return (
    <ReportPage
      view="satis-ekibi"
      title="Satış Ekibi Raporu"
      description="Satış ekibi bazında performansa genel bakış."
    />
  );
}
