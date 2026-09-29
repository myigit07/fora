"use client";

import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatEUR } from "@/lib/format";
import { EurWithContract, Money } from "@/components/ui/money";
import { EUR, formatMoneyPairText } from "@/lib/money";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { fadeInUp } from "@/lib/motion";
import type {
  ReportPdfModel,
  ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";
import { CHART_AQUA, CHART_BLUE, PIE_PALETTE } from "./chart-colors";
import { ToggleableChart } from "./toggleable-chart";
import { ChartTooltip } from "./report-tooltip";
import { ChartDataTable } from "./report-data-table";
import { ExportButtons } from "./export-buttons";
import { useReportPdfExport } from "./use-report-pdf-export";
import { captureChart } from "./chart-to-png";
import {
  computeApartmentTypeBreakdown,
  computeMonthlySales,
  computePerProjectSalesSummary,
  computeRecentSales,
  computeYearlySalesTotals,
  getAvailableYears,
  type SaleForReports,
} from "./aggregations";

const ALL_TIME = "all";
const ALL_PROJECTS = "all";
// "Son Yapılan Satışlar" varsayılan ilk 15 satır; "Devamını Gör" +15 açar.
const RECENT_PAGE_SIZE = 15;

const RADIAN = Math.PI / 180;
// Pasta diliminin dışına, kalıcı (hover'sız) etiket: "3+1: 55 Adet (%25,5)".
// Bir SVG <text> döndürür → recharts-surface içinde kalır, PDF SVG→PNG
// yakalamasında da görünür.
type PieDatum = { type: string; count: number; percent: number };
function renderPieLabel(props: unknown) {
  const p = props as {
    cx: number;
    cy: number;
    midAngle: number;
    outerRadius: number;
    payload?: PieDatum & { payload?: PieDatum };
  };
  // recharts sürüm/şekil farkı: datum bazen p.payload, bazen p.payload.payload.
  const d = p.payload?.payload ?? p.payload;
  if (!d) return null;
  const r = p.outerRadius + 14;
  const x = p.cx + r * Math.cos(-p.midAngle * RADIAN);
  const y = p.cy + r * Math.sin(-p.midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      textAnchor={x >= p.cx ? "start" : "end"}
      dominantBaseline="central"
      fontSize={10.5}
      fontWeight={600}
      // Sayfada tema rengi (koyu temada okunur); PDF yakalamasında (stilsiz SVG)
      // sınıf uygulanmaz, fill özniteliği koyu yedek renk olarak kalır.
      className="fill-foreground"
      fill="#1e293b"
    >
      {`${d.type}: ${d.count} Adet (%${d.percent.toLocaleString("tr-TR")})`}
    </text>
  );
}

export function SalesReportTab({ sales }: { sales: SaleForReports[] }) {
  const availableYears = useMemo(() => getAvailableYears(sales), [sales]);
  const [yearSelection, setYearSelection] = useState<string>(
    String(availableYears[0] ?? new Date().getFullYear())
  );
  const isAllTime = yearSelection === ALL_TIME;
  const year = isAllTime ? null : Number(yearSelection);

  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sales) map.set(s.projectId, s.projectName);
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "tr")
    );
  }, [sales]);
  const [projectSelection, setProjectSelection] = useState<string>(ALL_PROJECTS);
  const salesForCharts = useMemo(
    () =>
      projectSelection === ALL_PROJECTS
        ? sales
        : sales.filter((s) => s.projectId === projectSelection),
    [sales, projectSelection]
  );

  const monthlySales = useMemo(
    () => (year === null ? [] : computeMonthlySales(salesForCharts, year)),
    [salesForCharts, year]
  );
  const yearlyTotals = useMemo(
    () => computeYearlySalesTotals(salesForCharts),
    [salesForCharts]
  );
  const salesChartData = isAllTime ? yearlyTotals : monthlySales;
  const [apartmentTypeProjectId, setApartmentTypeProjectId] =
    useState<string>(ALL_PROJECTS);
  const apartmentBreakdownSales = useMemo(
    () =>
      apartmentTypeProjectId === ALL_PROJECTS
        ? sales
        : sales.filter((s) => s.projectId === apartmentTypeProjectId),
    [sales, apartmentTypeProjectId]
  );
  const apartmentBreakdown = useMemo(
    () => computeApartmentTypeBreakdown(apartmentBreakdownSales),
    [apartmentBreakdownSales]
  );
  const perProjectSummary = useMemo(
    () => computePerProjectSalesSummary(sales),
    [sales]
  );
  const recentSales = useMemo(() => computeRecentSales(sales), [sales]);
  const [recentVisible, setRecentVisible] = useState(RECENT_PAGE_SIZE);
  const visibleRecentSales = recentSales.slice(0, recentVisible);
  // Chart-shaped copy of the per-project summary: ToggleableChart keys its
  // XAxis on `label`, so expose projectName under that key (values unchanged).
  const perProjectChartData = useMemo(
    () =>
      perProjectSummary.map((p) => ({
        label: p.projectName,
        salesCount: p.salesCount,
        totalSalesEur: p.totalSalesEur,
      })),
    [perProjectSummary]
  );

  // Chart wrappers for PDF capture (recharts SVG lives inside each).
  const countChartRef = useRef<HTMLDivElement>(null);
  const amountChartRef = useRef<HTMLDivElement>(null);
  const pieChartRef = useRef<HTMLDivElement>(null);
  const projectChartRef = useRef<HTMLDivElement>(null);
  const { exportPdf, isExporting } = useReportPdfExport();

  const projectLabel =
    projectSelection === ALL_PROJECTS
      ? "Tümü"
      : projectOptions.find((p) => p.id === projectSelection)?.name ?? "Tümü";
  const periodLabel = isAllTime ? "Tüm Zamanlar" : String(year);

  async function buildPdfModel(): Promise<ReportPdfModel> {
    const periodHeader = isAllTime ? "Yıl" : "Ay";
    const sections: ReportPdfSection[] = [
      {
        heading: isAllTime ? "Yıllık Satış Adedi" : "Aylık Satış Adedi",
        description: `Proje: ${projectLabel} · ${periodLabel}`,
        chart: await captureChart(countChartRef.current),
        table: {
          columns: [{ header: periodHeader }, { header: "Adet", align: "right" }],
          rows: salesChartData.map((m) => [m.label, m.count]),
        },
      },
      {
        heading: isAllTime ? "Yıllık Satış Tutarı" : "Aylık Satış Tutarı",
        description: `Proje: ${projectLabel} · ${periodLabel}`,
        chart: await captureChart(amountChartRef.current),
        table: {
          columns: [{ header: periodHeader }, { header: "Tutar", align: "right" }],
          rows: salesChartData.map((m) => [m.label, formatEUR(m.totalEur)]),
        },
      },
      {
        heading: "Daire Tipi Dağılımı",
        description: `Proje: ${
          apartmentTypeProjectId === ALL_PROJECTS
            ? "Tümü"
            : projectOptions.find((p) => p.id === apartmentTypeProjectId)?.name ?? "Tümü"
        }`,
        // Pasta grafiği PDF'te NATIVE (vektör) çizilir — istemci SVG→PNG yakalaması
        // dilim-dışı etiketleri kaybettiği için. Ekrandaki PIE_PALETTE renkleriyle
        // birebir; dilimler/etiketler sunucuda ReportPdfDocument tarafından render edilir.
        pie:
          apartmentBreakdown.length > 0
            ? {
                slices: apartmentBreakdown.map((a, i) => ({
                  label: a.type,
                  count: a.count,
                  percent: a.percent,
                  color: PIE_PALETTE[i % PIE_PALETTE.length],
                })),
              }
            : undefined,
        table: {
          columns: [
            { header: "Tip" },
            { header: "Adet", align: "right" },
            { header: "Yüzde", align: "right" },
          ],
          rows: apartmentBreakdown.map((a) => [
            a.type,
            a.count,
            `%${a.percent.toLocaleString("tr-TR")}`,
          ]),
        },
      },
      {
        heading: "Proje Bazlı Satış Özeti",
        chart: await captureChart(projectChartRef.current),
        table: {
          columns: [
            { header: "Proje" },
            { header: "Satış Adedi", align: "right" },
            { header: "Toplam Satış", align: "right" },
          ],
          rows: perProjectSummary.map((p) => [
            p.projectName,
            p.salesCount,
            formatEUR(p.totalSalesEur),
          ]),
        },
      },
      {
        heading: "Son Yapılan Satışlar",
        // Ekrandaki "Devamını Gör" durumunu birebir yansıt (görünen satırlar),
        // tüm veri seti değil. Gizli satır varsa "X / Y" notu — tam liste Excel'de.
        note:
          recentSales.length > visibleRecentSales.length
            ? `${visibleRecentSales.length} / ${recentSales.length} satır gösteriliyor · Tam liste için Excel'e aktarın`
            : undefined,
        table: {
          columns: [
            { header: "Tarih" },
            { header: "Proje" },
            { header: "Daire(ler)" },
            { header: "Alıcı(lar)", width: 1.4 },
            { header: "Satış Fiyatı", align: "right" },
          ],
          rows: visibleRecentSales.map((r) => [
            r.contractDate.toLocaleDateString("tr-TR"),
            r.projectName,
            r.isOrtak ? `${r.unitNos} (Ortak)` : r.unitNos,
            r.customerName,
            formatMoneyPairText(r.salePriceEur, EUR, r.salePrice, r.currency),
          ]),
        },
      },
    ];

    return {
      title: "Satış Raporları",
      subtitle: `Proje: ${projectLabel} · ${periodLabel}`,
      sections,
    };
  }

  function handlePdfExport() {
    exportPdf(buildPdfModel, "satis-raporlari.pdf");
  }

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: isAllTime ? "Yıllık Satışlar" : "Aylık Satışlar",
          rows: salesChartData.map((m) => ({
            [isAllTime ? "Yıl" : "Ay"]: m.label,
            Adet: m.count,
            Tutar: m.totalEur,
          })),
          currencyColumns: ["Tutar"],
        },
        {
          name: "Daire Tipi Dağılımı",
          rows: apartmentBreakdown.map((a) => ({
            Tip: a.type,
            Adet: a.count,
            "Yüzde (%)": a.percent,
          })),
        },
        {
          name: "Proje Bazlı Özet",
          rows: perProjectSummary.map((p) => ({
            Proje: p.projectName,
            "Satış Adedi": p.salesCount,
            "Toplam Satış": p.totalSalesEur,
          })),
          currencyColumns: ["Toplam Satış"],
        },
        {
          name: "Son Yapılan Satışlar",
          rows: recentSales.map((r) => ({
            Tarih: r.contractDate.toLocaleDateString("tr-TR"),
            Proje: r.projectName,
            "Daire(ler)": r.isOrtak ? `${r.unitNos} (Ortak)` : r.unitNos,
            "Alıcı(lar)": r.customerName,
            "Satış Fiyatı": r.salePriceEur,
            // Çoklu para birimi: sözleşme birimi + o birimdeki tutar (EUR'da aynı).
            "Para Birimi": r.currency,
            "Sözleşme Para Birimi Tutarı": r.salePrice,
          })),
          currencyColumns: ["Satış Fiyatı"],
          numberColumns: ["Sözleşme Para Birimi Tutarı"],
        },
      ],
      "satis-raporlari.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Sözleşme tarihine göre satış hacmi, daire tipi dağılımı ve proje
          performansı.
        </p>
        <ExportButtons
          onExcel={handleExport}
          onPdf={handlePdfExport}
          isPdfLoading={isExporting}
        />
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            {isAllTime ? "Yıllık Satış Adedi" : "Aylık Satış Adedi"}
          </h2>
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select
                value={projectSelection}
                onValueChange={(v) => setProjectSelection(v ?? ALL_PROJECTS)}
              >
                <SelectTrigger className="w-36">
                  <SelectValue>
                    {(v: string) =>
                      v === ALL_PROJECTS
                        ? "Tümü"
                        : projectOptions.find((p) => p.id === v)?.name ?? "Tümü"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_PROJECTS}>Tümü</SelectItem>
                  {projectOptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Zaman Aralığı</span>
              <Select
                value={yearSelection}
                onValueChange={(v) => setYearSelection(v ?? ALL_TIME)}
              >
                <SelectTrigger className="w-32">
                  <SelectValue>
                    {(v: string) => (v === ALL_TIME ? "Tüm Zamanlar" : v)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_TIME}>Tüm Zamanlar</SelectItem>
                  {availableYears.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          {isAllTime
            ? "Tüm yıllar için yıl bazında sözleşme adedi."
            : `${year} yılı için ay bazında sözleşme adedi.`}
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div ref={countChartRef}>
            <ToggleableChart
              data={salesChartData}
              dataKey="count"
              name="Adet"
              color={CHART_BLUE}
            />
          </div>
          <ChartDataTable
            columns={[
              { key: "label", header: isAllTime ? "Yıl" : "Ay" },
              { key: "count", header: "Adet", align: "right" },
            ]}
            rows={salesChartData}
          />
        </div>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          {isAllTime ? "Yıllık Satış Tutarı" : "Aylık Satış Tutarı"}
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          {isAllTime
            ? "Tüm yıllar için yıl bazında toplam sözleşme tutarı (€)."
            : `${year} yılı için ay bazında toplam sözleşme tutarı (€).`}
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div ref={amountChartRef}>
            <ToggleableChart
              data={salesChartData}
              dataKey="totalEur"
              name="Tutar"
              color={CHART_AQUA}
              valueFormatter={(v) => formatEUR(v)}
            />
          </div>
          <ChartDataTable
            columns={[
              { key: "label", header: isAllTime ? "Yıl" : "Ay" },
              {
                key: "totalEur",
                header: "Tutar",
                align: "right",
                format: (row) => formatEUR(Number(row.totalEur)),
              },
            ]}
            rows={salesChartData}
          />
        </div>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Daire Tipi Dağılımı
          </h2>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Proje</span>
            <Select
              value={apartmentTypeProjectId}
              onValueChange={(v) => setApartmentTypeProjectId(v ?? ALL_PROJECTS)}
            >
              <SelectTrigger className="w-40">
                <SelectValue>
                  {(v: string) =>
                    v === ALL_PROJECTS
                      ? "Tümü"
                      : projectOptions.find((p) => p.id === v)?.name ?? "Tümü"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PROJECTS}>Tümü</SelectItem>
                {projectOptions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {apartmentBreakdown.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Veri yok.
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
            <motion.div
              ref={pieChartRef}
              variants={fadeInUp}
              initial="hidden"
              animate="show"
              style={{ width: "100%", height: 300 }}
            >
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={apartmentBreakdown}
                    dataKey="count"
                    nameKey="type"
                    innerRadius={48}
                    outerRadius={82}
                    paddingAngle={2}
                    isAnimationActive
                    animationDuration={600}
                    label={renderPieLabel}
                    labelLine={{ stroke: "#cbd5e1", strokeWidth: 1 }}
                  >
                    {apartmentBreakdown.map((entry, index) => (
                      <Cell
                        key={entry.type}
                        fill={PIE_PALETTE[index % PIE_PALETTE.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={
                      <ChartTooltip
                        formatter={(value, _name, entry) => [
                          `${value} (%${entry.payload?.percent})`,
                          String(entry.payload?.type ?? ""),
                        ]}
                      />
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
            </motion.div>
            <ChartDataTable
              columns={[
                { key: "type", header: "Tip" },
                { key: "count", header: "Adet", align: "right" },
                {
                  key: "percent",
                  header: "Yüzde",
                  align: "right",
                  format: (row) => `%${Number(row.percent).toLocaleString("tr-TR")}`,
                },
              ]}
              rows={apartmentBreakdown}
            />
          </div>
        )}
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Proje Bazlı Satış Özeti
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Proje bazında toplam sözleşme tutarı (€). Liste görünümünde satış adedi
          de yer alır.
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div ref={projectChartRef}>
            <ToggleableChart
              data={perProjectChartData}
              dataKey="totalSalesEur"
              name="Toplam Satış"
              color={CHART_BLUE}
              angledLabels
              valueFormatter={(v) => formatEUR(v)}
              height={320}
            />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proje</TableHead>
                <TableHead>Satış Adedi</TableHead>
                <TableHead>Toplam Satış</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {perProjectSummary.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-muted-foreground">
                    Veri yok.
                  </TableCell>
                </TableRow>
              )}
              {perProjectSummary.map((p) => (
                <TableRow key={p.projectName}>
                  <TableCell className="font-medium">{p.projectName}</TableCell>
                  <TableCell>{p.salesCount}</TableCell>
                  <TableCell><Money value={p.totalSalesEur} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Son Yapılan Satışlar
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Sözleşme tarihine göre en yeni satışlar. Çok daireli sözleşmeler tek
          satırda birleşik gösterilir.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Proje</TableHead>
              <TableHead>Daire(ler)</TableHead>
              <TableHead>Alıcı(lar)</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSales.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {visibleRecentSales.map((r) => (
              <TableRow key={r.key}>
                <TableCell>{r.contractDate.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell>{r.projectName}</TableCell>
                <TableCell className="font-medium">
                  {r.unitNos}
                  {r.isOrtak && (
                    <span className="ml-1 text-xs text-muted-foreground">(Ortak)</span>
                  )}
                </TableCell>
                <TableCell>{r.customerName}</TableCell>
                <TableCell>
                  <EurWithContract eur={r.salePriceEur} value={r.salePrice} currency={r.currency} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {recentSales.length > RECENT_PAGE_SIZE && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {Math.min(recentVisible, recentSales.length)} / {recentSales.length} satır
              gösteriliyor
            </span>
            {recentVisible < recentSales.length && (
              <Button
                variant="outline"
                onClick={() => setRecentVisible((v) => v + RECENT_PAGE_SIZE)}
              >
                Devamını Gör
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
