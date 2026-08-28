"use client";

import { useMemo } from "react";
import { Download, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatEUR } from "@/lib/format";
import { Money } from "@/components/ui/money";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { MultiSeriesToggleableChart } from "./multi-series-chart";
import { ChartDataTable } from "./report-data-table";
import {
  computePerPersonSummary,
  computePersonMonthComparison,
  computePersonMonthlySeries,
  getSalesRep,
  getSalesManager,
  type SaleForReports,
} from "./aggregations";

function ChangeBadge({ percent }: { percent: number }) {
  if (percent === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  const isUp = percent > 0;
  return (
    <span
      className={
        "inline-flex items-center gap-1 font-medium " +
        (isUp ? "text-success-text" : "text-danger-text")
      }
    >
      {isUp ? (
        <TrendingUp className="h-3.5 w-3.5" />
      ) : (
        <TrendingDown className="h-3.5 w-3.5" />
      )}
      {isUp ? "+" : ""}
      {percent.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}%
    </span>
  );
}

// One full breakdown (summary + month comparison + monthly chart) for a
// person dimension: Satış Temsilcisi or Satış Sorumlusu.
function PersonBreakdown({
  heading,
  personLabel,
  summary,
  monthComparison,
  monthlySeries,
}: {
  heading: string;
  personLabel: string;
  summary: ReturnType<typeof computePerPersonSummary>;
  monthComparison: ReturnType<typeof computePersonMonthComparison>;
  monthlySeries: ReturnType<typeof computePersonMonthlySeries>;
}) {
  return (
    <>
      <div className="card-surface p-5">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          {heading} Bazlı Özet
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{personLabel}</TableHead>
              <TableHead>Toplam Satış Adedi</TableHead>
              <TableHead>Toplam Ciro</TableHead>
              <TableHead>Baz Fiyat Toplamı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {summary.map((r) => (
              <TableRow key={r.personId}>
                <TableCell className="font-medium">{r.personName}</TableCell>
                <TableCell>{r.salesCount}</TableCell>
                <TableCell><Money value={r.totalRevenueEur} /></TableCell>
                <TableCell><Money value={r.totalBasePriceEur} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          {heading} — Geçen Ay / Bu Ay Karşılaştırması
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Sözleşme tarihine göre kişi başına aylık değişim.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{personLabel}</TableHead>
              <TableHead>Bu Ay Adet</TableHead>
              <TableHead>Bu Ay Ciro</TableHead>
              <TableHead>Geçen Ay Adet</TableHead>
              <TableHead>Geçen Ay Ciro</TableHead>
              <TableHead>Değişim</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {monthComparison.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {monthComparison.map((r) => (
              <TableRow key={r.personId}>
                <TableCell className="font-medium">{r.personName}</TableCell>
                <TableCell>{r.thisMonthCount}</TableCell>
                <TableCell><Money value={r.thisMonthRevenue} /></TableCell>
                <TableCell>{r.lastMonthCount}</TableCell>
                <TableCell><Money value={r.lastMonthRevenue} /></TableCell>
                <TableCell>
                  <ChangeBadge percent={r.revenueChangePercent} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          {heading} Bazlı Aylık Performans
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Son 6 ayda kişi başına sözleşme cirosu (€).
        </p>
        {monthlySeries.people.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Veri yok.
          </p>
        ) : (
          <>
            <MultiSeriesToggleableChart
              data={monthlySeries.data}
              series={monthlySeries.people.map((p) => ({ key: p.id, name: p.name }))}
              valueFormatter={(v) => formatEUR(v)}
            />
            <ChartDataTable
              columns={[
                { key: "label", header: "Ay" },
                ...monthlySeries.people.map((p) => ({
                  key: p.id,
                  header: p.name,
                  align: "right" as const,
                  format: (row: Record<string, unknown>) =>
                    formatEUR(Number(row[p.id] ?? 0)),
                })),
              ]}
              rows={monthlySeries.data}
            />
          </>
        )}
      </div>
    </>
  );
}

export function SalesTeamReportTab({ sales }: { sales: SaleForReports[] }) {
  const repSummary = useMemo(() => computePerPersonSummary(sales, getSalesRep), [sales]);
  const repComparison = useMemo(
    () => computePersonMonthComparison(sales, getSalesRep),
    [sales]
  );
  const repSeries = useMemo(
    () => computePersonMonthlySeries(sales, getSalesRep, 6),
    [sales]
  );

  const managerSummary = useMemo(
    () => computePerPersonSummary(sales, getSalesManager),
    [sales]
  );
  const managerComparison = useMemo(
    () => computePersonMonthComparison(sales, getSalesManager),
    [sales]
  );
  const managerSeries = useMemo(
    () => computePersonMonthlySeries(sales, getSalesManager, 6),
    [sales]
  );

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Sorumlu Özeti",
          rows: repSummary.map((r) => ({
            Sorumlu: r.personName,
            "Satış Adedi": r.salesCount,
            "Toplam Ciro": r.totalRevenueEur,
            "Baz Fiyat Toplamı": r.totalBasePriceEur,
          })),
          currencyColumns: ["Toplam Ciro", "Baz Fiyat Toplamı"],
        },
        {
          name: "Sorumlu Ay Karşılaştırma",
          rows: repComparison.map((r) => ({
            Sorumlu: r.personName,
            "Bu Ay Adet": r.thisMonthCount,
            "Bu Ay Ciro": r.thisMonthRevenue,
            "Geçen Ay Adet": r.lastMonthCount,
            "Geçen Ay Ciro": r.lastMonthRevenue,
            "Değişim (%)": r.revenueChangePercent,
          })),
          currencyColumns: ["Bu Ay Ciro", "Geçen Ay Ciro"],
        },
        {
          name: "Temsilci Özeti",
          rows: managerSummary.map((r) => ({
            Temsilci: r.personName,
            "Satış Adedi": r.salesCount,
            "Toplam Ciro": r.totalRevenueEur,
            "Baz Fiyat Toplamı": r.totalBasePriceEur,
          })),
          currencyColumns: ["Toplam Ciro", "Baz Fiyat Toplamı"],
        },
        {
          name: "Temsilci Ay Karşılaştırma",
          rows: managerComparison.map((r) => ({
            Temsilci: r.personName,
            "Bu Ay Adet": r.thisMonthCount,
            "Bu Ay Ciro": r.thisMonthRevenue,
            "Geçen Ay Adet": r.lastMonthCount,
            "Geçen Ay Ciro": r.lastMonthRevenue,
            "Değişim (%)": r.revenueChangePercent,
          })),
          currencyColumns: ["Bu Ay Ciro", "Geçen Ay Ciro"],
        },
      ],
      "satis-ekibi-raporu.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Satış sorumlusu ve satış temsilcisi bazında sözleşme hacmi ve aylık
          performans trendi.
        </p>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Excel&apos;e Aktar
        </Button>
      </div>

      {/* salesRep (repSummary) is displayed as "Satış Sorumlusu"; salesManager
          (managerSummary) as "Satış Temsilcisi" — the DATA source is unchanged,
          only the display label. */}
      <PersonBreakdown
        heading="Satış Sorumlusu"
        personLabel="Sorumlu"
        summary={repSummary}
        monthComparison={repComparison}
        monthlySeries={repSeries}
      />

      <PersonBreakdown
        heading="Satış Temsilcisi"
        personLabel="Temsilci"
        summary={managerSummary}
        monthComparison={managerComparison}
        monthlySeries={managerSeries}
      />
    </div>
  );
}
