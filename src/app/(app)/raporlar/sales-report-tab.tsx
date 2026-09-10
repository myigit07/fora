"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Download } from "lucide-react";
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
import { Money } from "@/components/ui/money";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { fadeInUp } from "@/lib/motion";
import { CATEGORICAL_PALETTE, CHART_AQUA, CHART_BLUE } from "./chart-colors";
import { ToggleableChart } from "./toggleable-chart";
import { ChartTooltip } from "./report-tooltip";
import { ChartDataTable } from "./report-data-table";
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
          })),
          currencyColumns: ["Satış Fiyatı"],
        },
      ],
      "satis-raporlari.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Sözleşme tarihine göre satış hacmi, daire tipi dağılımı ve proje
          performansı.
        </p>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Excel&apos;e Aktar
        </Button>
      </div>

      <div className="card-surface p-5">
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
          <ToggleableChart
            data={salesChartData}
            dataKey="count"
            name="Adet"
            color={CHART_BLUE}
          />
          <ChartDataTable
            columns={[
              { key: "label", header: isAllTime ? "Yıl" : "Ay" },
              { key: "count", header: "Adet", align: "right" },
            ]}
            rows={salesChartData}
          />
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          {isAllTime ? "Yıllık Satış Tutarı" : "Aylık Satış Tutarı"}
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          {isAllTime
            ? "Tüm yıllar için yıl bazında toplam sözleşme tutarı (€)."
            : `${year} yılı için ay bazında toplam sözleşme tutarı (€).`}
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <ToggleableChart
            data={salesChartData}
            dataKey="totalEur"
            name="Tutar"
            color={CHART_AQUA}
            valueFormatter={(v) => formatEUR(v)}
          />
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

      <div className="card-surface p-5">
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
              variants={fadeInUp}
              initial="hidden"
              animate="show"
              style={{ width: "100%", height: 260 }}
            >
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={apartmentBreakdown}
                    dataKey="count"
                    nameKey="type"
                    innerRadius={55}
                    outerRadius={100}
                    paddingAngle={2}
                    isAnimationActive
                    animationDuration={600}
                  >
                    {apartmentBreakdown.map((entry, index) => (
                      <Cell
                        key={entry.type}
                        fill={CATEGORICAL_PALETTE[index % CATEGORICAL_PALETTE.length]}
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

      <div className="card-surface p-5">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Proje Bazlı Satış Özeti
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Proje bazında toplam sözleşme tutarı (€). Liste görünümünde satış adedi
          de yer alır.
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <ToggleableChart
            data={perProjectChartData}
            dataKey="totalSalesEur"
            name="Toplam Satış"
            color={CHART_BLUE}
            angledLabels
            valueFormatter={(v) => formatEUR(v)}
            height={320}
          />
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

      <div className="card-surface p-5">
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
                <TableCell><Money value={r.salePriceEur} /></TableCell>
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
