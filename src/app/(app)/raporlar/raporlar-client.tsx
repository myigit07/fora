"use client";

import dynamic from "next/dynamic";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentsReportTab } from "./agents-report-tab";
import type { SaleForReports } from "./aggregations";

function ReportTabSkeleton() {
  return (
    <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
      Yükleniyor...
    </div>
  );
}

// Charts (recharts) are a large dependency; load them only once a chart tab
// is actually opened instead of bundling them into every /raporlar visit.
const SalesReportTab = dynamic(
  () => import("./sales-report-tab").then((m) => m.SalesReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const ReceivablesReportTab = dynamic(
  () => import("./receivables-report-tab").then((m) => m.ReceivablesReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const SalesTeamReportTab = dynamic(
  () => import("./sales-team-report-tab").then((m) => m.SalesTeamReportTab),
  { ssr: false, loading: ReportTabSkeleton }
);
const RealizedCollectionsReportTab = dynamic(
  () =>
    import("./realized-collections-report-tab").then(
      (m) => m.RealizedCollectionsReportTab
    ),
  { ssr: false, loading: ReportTabSkeleton }
);

export function RaporlarClient({ sales }: { sales: SaleForReports[] }) {
  return (
    <Tabs defaultValue="satis">
      <TabsList>
        <TabsTrigger value="satis">Satış Raporları</TabsTrigger>
        <TabsTrigger value="tahsilat">Tahsilat &amp; Alacak Raporları</TabsTrigger>
        <TabsTrigger value="emlakci">Emlakçı &amp; Komisyon Raporları</TabsTrigger>
        <TabsTrigger value="gerceklesen">Gerçekleşen Tahsilat Raporu</TabsTrigger>
        <TabsTrigger value="ekip">Satış Ekibi Raporu</TabsTrigger>
      </TabsList>

      <TabsContent value="satis" className="mt-4">
        <SalesReportTab sales={sales} />
      </TabsContent>
      <TabsContent value="tahsilat" className="mt-4">
        <ReceivablesReportTab sales={sales} />
      </TabsContent>
      <TabsContent value="emlakci" className="mt-4">
        <AgentsReportTab sales={sales} />
      </TabsContent>
      <TabsContent value="gerceklesen" className="mt-4">
        <RealizedCollectionsReportTab sales={sales} />
      </TabsContent>
      <TabsContent value="ekip" className="mt-4">
        <SalesTeamReportTab sales={sales} />
      </TabsContent>
    </Tabs>
  );
}
