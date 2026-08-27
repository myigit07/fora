import { ReportPage } from "../report-page";

export const dynamic = "force-dynamic";

export default function TahsilatAlacakRaporlariPage() {
  return (
    <ReportPage
      view="tahsilat-alacak"
      title="Tahsilat & Alacak Raporları"
      description="Tahsilat ve kalan alacak analizlerine genel bakış."
    />
  );
}
