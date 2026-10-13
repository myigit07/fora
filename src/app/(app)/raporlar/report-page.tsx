import { BarChart3 } from "lucide-react";
import { requirePermissionPage } from "@/lib/guards";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { getReportSales } from "./get-report-sales";
import { ReportView, type ReportViewKey } from "./report-view";

/**
 * Shared shell for the five report routes. Each route page supplies its own
 * view key + title/description; the data query + page chrome are identical.
 */
export async function ReportPage({
  view,
  title,
  description,
}: {
  view: ReportViewKey;
  title: string;
  description: string;
}) {
  // Page-layer guard for all five report routes (each route page also guards).
  // getReportSales guards again at the data layer — both layers are intentional.
  await requirePermissionPage("reports.view");
  const sales = await getReportSales();

  return (
    <div className="relative space-y-5">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader icon={BarChart3} title={title} description={description} />
      </FadeIn>
      <div className="relative z-10">
        <ReportView view={view} sales={sales} />
      </div>
    </div>
  );
}
