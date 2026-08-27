"use client";

import dynamic from "next/dynamic";
import type { SaleForReports } from "./aggregations";

function ReportTabSkeleton() {
  return (
    <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
      Yükleniyor...
    </div>
  );
}

// Charts (recharts) are a large dependency; each report is now its own route,
// so we still load its chart component lazily (per-route chunk) instead of
// bundling every chart into one report page.
const SalesReportTab = dynamic(
  () => import("./sales-report-tab").then((m) => m.SalesReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const ReceivablesReportTab = dynamic(
  () => import("./receivables-report-tab").then((m) => m.ReceivablesReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const AgentsReportTab = dynamic(
  () => import("./agents-report-tab").then((m) => m.AgentsReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const RealizedCollectionsReportTab = dynamic(
  () =>
    import("./realized-collections-report-tab").then(
      (m) => m.RealizedCollectionsReportTab
    ),
  { ssr: false, loading: ReportTabSkeleton }
);
const SalesTeamReportTab = dynamic(
  () => import("./sales-team-report-tab").then((m) => m.SalesTeamReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);

export type ReportViewKey =
  | "satis"
  | "tahsilat-alacak"
  | "acente-komisyon"
  | "gerceklesen-tahsilat"
  | "satis-ekibi";

export function ReportView({
  view,
  sales,
}: {
  view: ReportViewKey;
  sales: SaleForReports[];
}) {
  switch (view) {
    case "satis":
      return <SalesReportTab sales={sales} />;
    case "tahsilat-alacak":
      return <ReceivablesReportTab sales={sales} />;
    case "acente-komisyon":
      return <AgentsReportTab sales={sales} />;
    case "gerceklesen-tahsilat":
      return <RealizedCollectionsReportTab sales={sales} />;
    case "satis-ekibi":
      return <SalesTeamReportTab sales={sales} />;
  }
}
