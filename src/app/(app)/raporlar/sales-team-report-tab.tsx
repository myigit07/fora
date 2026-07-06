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
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { MultiSeriesToggleableChart } from "./multi-series-chart";
import { ChartDataTable } from "./report-data-table";
import {
  computePerSalesRepSummary,
  computeSalesRepMonthComparison,
  computeSalesRepMonthlySeries,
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
        (isUp
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-red-600 dark:text-red-400")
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

export function SalesTeamReportTab({ sales }: { sales: SaleForReports[] }) {
  const perRepSummary = useMemo(() => computePerSalesRepSummary(sales), [sales]);
  const monthComparison = useMemo(
    () => computeSalesRepMonthComparison(sales),
    [sales]
  );
  const monthlySeries = useMemo(
    () => computeSalesRepMonthlySeries(sales, 6),
    [sales]
  );

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Temsilci Özeti",
          rows: perRepSummary.map((r) => ({
            Temsilci: r.salesRepName,
            "Satış Adedi": r.salesCount,
            "Toplam Ciro": r.totalRevenueEur,
            "Baz Fiyat Toplamı": r.totalBasePriceEur,
          })),
        },
        {
          name: "Ay Karşılaştırma",
          rows: monthComparison.map((r) => ({
            Temsilci: r.salesRepName,
            "Bu Ay Adet": r.thisMonthCount,
            "Bu Ay Ciro": r.thisMonthRevenue,
            "Geçen Ay Adet": r.lastMonthCount,
            "Geçen Ay Ciro": r.lastMonthRevenue,
            "Değişim (%)": r.revenueChangePercent,
          })),
        },
      ],
      "satis-ekibi-raporu.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Satış temsilcisi bazında sözleşme hacmi ve aylık performans trendi.
        </p>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Excel&apos;e Aktar
        </Button>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
          Temsilci Bazlı Özet
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Temsilci</TableHead>
              <TableHead>Toplam Satış Adedi</TableHead>
              <TableHead>Toplam Ciro</TableHead>
              <TableHead>Baz Fiyat Toplamı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perRepSummary.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {perRepSummary.map((r) => (
              <TableRow key={r.salesRepId}>
                <TableCell className="font-medium">{r.salesRepName}</TableCell>
                <TableCell>{r.salesCount}</TableCell>
                <TableCell>{formatEUR(r.totalRevenueEur)}</TableCell>
                <TableCell>{formatEUR(r.totalBasePriceEur)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
          Geçen Ay — Bu Ay Karşılaştırması
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Sözleşme tarihine göre temsilci başına aylık değişim.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Temsilci</TableHead>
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
              <TableRow key={r.salesRepId}>
                <TableCell className="font-medium">{r.salesRepName}</TableCell>
                <TableCell>{r.thisMonthCount}</TableCell>
                <TableCell>{formatEUR(r.thisMonthRevenue)}</TableCell>
                <TableCell>{r.lastMonthCount}</TableCell>
                <TableCell>{formatEUR(r.lastMonthRevenue)}</TableCell>
                <TableCell>
                  <ChangeBadge percent={r.revenueChangePercent} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
          Temsilci Bazlı Aylık Performans
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Son 6 ayda temsilci başına sözleşme cirosu (€).
        </p>
        {monthlySeries.reps.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Veri yok.
          </p>
        ) : (
          <>
            <MultiSeriesToggleableChart
              data={monthlySeries.data}
              series={monthlySeries.reps.map((r) => ({ key: r.id, name: r.name }))}
              valueFormatter={(v) => formatEUR(v)}
            />
            <ChartDataTable
              columns={[
                { key: "label", header: "Ay" },
                ...monthlySeries.reps.map((r) => ({
                  key: r.id,
                  header: r.name,
                  align: "right" as const,
                  format: (row: Record<string, unknown>) =>
                    formatEUR(Number(row[r.id] ?? 0)),
                })),
              ]}
              rows={monthlySeries.data}
            />
          </>
        )}
      </div>
    </div>
  );
}
