import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default function GerceklesenTahsilatRaporuPage() {
  return (
    <ReportPage
      view="gerceklesen-tahsilat"
      title="Gerçekleşen Tahsilat Raporu"
      description="Dönemsel gerçekleşen tahsilatlara genel bakış."
    />
  );
}
