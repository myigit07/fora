"use client";

import { useMemo, useRef, type RefObject } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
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
import type {
  ReportPdfModel,
  ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";
import { MultiSeriesToggleableChart } from "./multi-series-chart";
import { ChartDataTable } from "./report-data-table";
import { ExportButtons } from "./export-buttons";
import { useReportPdfExport } from "./use-report-pdf-export";
import { captureChart } from "./chart-to-png";
import {
  computePerPersonSummary,
  computePersonMonthComparison,
  computePersonMonthlySeries,
  getCurrentSalesReps,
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

// One full breakdown (summary + month comparison + monthly chart) for the
// Güncel Satış Temsilcisi person dimension (contract-level, çoklu — tam sayım).

// Tam sayım dipnotu — rows are per-person portfolios, not additive.
const SHARED_SALES_NOTE =
  "Birden fazla Güncel Satış Temsilcisi olan sözleşmelerin satışları her temsilcinin satırında tam sayılır; bu yüzden satırlar toplanmamalıdır.";
function PersonBreakdown({
  heading,
  personLabel,
  summary,
  monthComparison,
  monthlySeries,
  chartRef,
}: {
  heading: string;
  personLabel: string;
  summary: ReturnType<typeof computePerPersonSummary>;
  monthComparison: ReturnType<typeof computePersonMonthComparison>;
  monthlySeries: ReturnType<typeof computePersonMonthlySeries>;
  // Aylık Performans grafiğini PDF yakalaması için sarar (parent'ta tanımlı ref).
  chartRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          {heading} Bazlı Özet
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">{SHARED_SALES_NOTE}</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{personLabel}</TableHead>
              <TableHead>Toplam Satış Adedi</TableHead>
              <TableHead>Paylaşılan</TableHead>
              <TableHead>Toplam Ciro</TableHead>
              <TableHead>Baz Fiyat Toplamı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {summary.map((r) => (
              <TableRow key={r.personId}>
                <TableCell className="font-medium">{r.personName}</TableCell>
                <TableCell>{r.salesCount}</TableCell>
                <TableCell>{r.sharedCount}</TableCell>
                <TableCell><Money value={r.totalRevenueEur} /></TableCell>
                <TableCell><Money value={r.totalBasePriceEur} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-[0.8571rem]">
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

      <div className="card-surface p-[0.8571rem]">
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
            <div ref={chartRef}>
              <MultiSeriesToggleableChart
                data={monthlySeries.data}
                series={monthlySeries.people.map((p) => ({ key: p.id, name: p.name }))}
                valueFormatter={(v) => formatEUR(v)}
              />
            </div>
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
  const managerSummary = useMemo(
    () => computePerPersonSummary(sales, getCurrentSalesReps),
    [sales]
  );
  const managerComparison = useMemo(
    () => computePersonMonthComparison(sales, getCurrentSalesReps),
    [sales]
  );
  const managerSeries = useMemo(
    () => computePersonMonthlySeries(sales, getCurrentSalesReps, 6),
    [sales]
  );

  const perfChartRef = useRef<HTMLDivElement>(null);
  const { exportPdf, isExporting } = useReportPdfExport();

  async function buildPdfModel(): Promise<ReportPdfModel> {
    const sections: ReportPdfSection[] = [
      {
        heading: "Güncel Satış Temsilcisi Bazlı Özet",
        description: SHARED_SALES_NOTE,
        table: {
          columns: [
            { header: "Temsilci", width: 1.3 },
            { header: "Toplam Satış Adedi", align: "right" },
            { header: "Paylaşılan", align: "right" },
            { header: "Toplam Ciro", align: "right" },
            { header: "Baz Fiyat Toplamı", align: "right" },
          ],
          rows: managerSummary.map((r) => [
            r.personName,
            r.salesCount,
            r.sharedCount,
            formatEUR(r.totalRevenueEur),
            formatEUR(r.totalBasePriceEur),
          ]),
        },
      },
      {
        heading: "Güncel Satış Temsilcisi — Geçen Ay / Bu Ay Karşılaştırması",
        description: "Sözleşme tarihine göre kişi başına aylık değişim.",
        table: {
          columns: [
            { header: "Temsilci", width: 1.3 },
            { header: "Bu Ay Adet", align: "right" },
            { header: "Bu Ay Ciro", align: "right" },
            { header: "Geçen Ay Adet", align: "right" },
            { header: "Geçen Ay Ciro", align: "right" },
            { header: "Değişim", align: "right" },
          ],
          rows: managerComparison.map((r) => [
            r.personName,
            r.thisMonthCount,
            formatEUR(r.thisMonthRevenue),
            r.lastMonthCount,
            formatEUR(r.lastMonthRevenue),
            `${r.revenueChangePercent > 0 ? "+" : ""}${r.revenueChangePercent.toLocaleString(
              "tr-TR",
              { maximumFractionDigits: 1 }
            )}%`,
          ]),
        },
      },
      {
        heading: "Güncel Satış Temsilcisi Bazlı Aylık Performans",
        description: "Son 6 ayda kişi başına sözleşme cirosu (€).",
        chart: await captureChart(perfChartRef.current),
        table:
          managerSeries.people.length > 0
            ? {
                columns: [
                  { header: "Ay" },
                  ...managerSeries.people.map((p) => ({
                    header: p.name,
                    align: "right" as const,
                  })),
                ],
                rows: managerSeries.data.map((row) => [
                  String(row.label),
                  ...managerSeries.people.map((p) => formatEUR(Number(row[p.id] ?? 0))),
                ]),
              }
            : undefined,
      },
    ];
    return { title: "Satış Ekibi Raporu", sections };
  }

  function handlePdfExport() {
    exportPdf(buildPdfModel, "satis-ekibi-raporu.pdf");
  }

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Temsilci Özeti",
          rows: managerSummary.map((r) => ({
            Temsilci: r.personName,
            "Satış Adedi": r.salesCount,
            "Paylaşılan": r.sharedCount,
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
        {
          // Son 6 ay, temsilci başına aylık ciro (€) — ekrandaki grafiğin/veri
          // tablosunun kaynağı. Her temsilci kendi (para) sütunu olur.
          name: "Temsilci Aylık Performans",
          rows: managerSeries.data.map((row) => {
            const out: Record<string, string | number> = { Ay: String(row.label) };
            for (const p of managerSeries.people) {
              out[p.name] = Number(row[p.id] ?? 0);
            }
            return out;
          }),
          currencyColumns: managerSeries.people.map((p) => p.name),
        },
      ],
      "satis-ekibi-raporu.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Satış temsilcisi bazında sözleşme hacmi ve aylık performans trendi.
        </p>
        <ExportButtons
          onExcel={handleExport}
          onPdf={handlePdfExport}
          isPdfLoading={isExporting}
        />
      </div>

      {/* Güncel Satış Temsilcisi (contract-level, çoklu). Tam sayım: a shared
          sale counts fully in every current rep's row — rows are not additive. */}
      <PersonBreakdown
        heading="Güncel Satış Temsilcisi"
        personLabel="Temsilci"
        summary={managerSummary}
        monthComparison={managerComparison}
        monthlySeries={managerSeries}
        chartRef={perfChartRef}
      />
    </div>
  );
}
