"use client";

import { useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, LineChart as LineChartIcon, List, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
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
import type {
  ReportPdfModel,
  ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";
import { fadeInUp } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { CHART_BLUE } from "./chart-colors";
import { ChartTooltip } from "./report-tooltip";
import { ChartDataTable } from "./report-data-table";
import { ExportButtons } from "./export-buttons";
import { useReportPdfExport } from "./use-report-pdf-export";
import { captureChart } from "./chart-to-png";
import {
  computeRealizedCollections,
  MONTH_LABELS,
  type SaleForReports,
} from "./aggregations";

const ALL = "__all__";

const DATE_RANGE_OPTIONS = [
  { value: "1", label: "Son 1 Ay" },
  { value: "3", label: "Son 3 Ay" },
  { value: "6", label: "Son 6 Ay" },
  { value: "12", label: "Son 1 Yıl" },
  { value: "all", label: "Tüm Zamanlar" },
  { value: "manual", label: "Manuel Aralık" },
] as const;

type ViewMode = "bar" | "line" | "list";

function monthsAgo(months: number) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d;
}

function ViewModeToggle({
  value,
  onChange,
}: {
  value: ViewMode;
  onChange: (value: ViewMode) => void;
}) {
  const options: { value: ViewMode; label: string; icon: typeof BarChart3 }[] = [
    { value: "bar", label: "Çubuk", icon: BarChart3 },
    { value: "line", label: "Çizgi", icon: LineChartIcon },
    { value: "list", label: "Liste", icon: List },
  ];
  return (
    <div className="inline-flex rounded-lg border p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            value === o.value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <o.icon className="h-3.5 w-3.5" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function RealizedCollectionsReportTab({ sales }: { sales: SaleForReports[] }) {
  const [projectId, setProjectId] = useState(ALL);
  const [dateRange, setDateRange] = useState("6");
  const [manualFrom, setManualFrom] = useState<Date | undefined>();
  const [manualTo, setManualTo] = useState<Date | undefined>();
  const [viewMode, setViewMode] = useState<ViewMode>("bar");
  const [showOverdueBadge, setShowOverdueBadge] = useState(false);
  const gradientId = useId();

  // Ay Bazlı Gerçekleşen Tahsilat grafiğini PDF için yakalar (liste görünümünde
  // recharts SVG olmadığından captureChart undefined döner → tablo-only).
  const monthlyChartRef = useRef<HTMLDivElement>(null);
  const { exportPdf, isExporting } = useReportPdfExport();

  const projectOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const s of sales) byId.set(s.projectId, s.projectName);
    return Array.from(byId.entries()).map(([id, name]) => ({ id, name }));
  }, [sales]);

  const { start, end } = useMemo(() => {
    if (dateRange === "all") return { start: undefined, end: undefined };
    if (dateRange === "manual") return { start: manualFrom, end: manualTo };
    return { start: monthsAgo(Number(dateRange)), end: undefined };
  }, [dateRange, manualFrom, manualTo]);

  const rows = useMemo(
    () =>
      computeRealizedCollections(sales, {
        projectId: projectId === ALL ? undefined : projectId,
        start,
        end,
      }),
    [sales, projectId, start, end]
  );

  const recentRows = useMemo(() => rows.slice(0, 20), [rows]);

  const monthlyChartData = useMemo(() => {
    const buckets = new Map<
      string,
      { label: string; totalEur: number; sortKey: number }
    >();
    for (const r of rows) {
      const key = `${r.date.getFullYear()}-${r.date.getMonth()}`;
      const existing = buckets.get(key) ?? {
        label: `${MONTH_LABELS[r.date.getMonth()]} ${r.date.getFullYear()}`,
        totalEur: 0,
        sortKey: r.date.getFullYear() * 12 + r.date.getMonth(),
      };
      existing.totalEur += r.amountEur;
      buckets.set(key, existing);
    }
    return Array.from(buckets.values()).sort((a, b) => a.sortKey - b.sortKey);
  }, [rows]);

  async function buildPdfModel(): Promise<ReportPdfModel> {
    const projectLabel =
      projectId === ALL ? "Tümü" : projectOptions.find((p) => p.id === projectId)?.name ?? projectId;
    const rangeLabel =
      DATE_RANGE_OPTIONS.find((o) => o.value === dateRange)?.label ?? dateRange;
    const filterDesc = `Proje: ${projectLabel} · Aralık: ${rangeLabel}`;

    const sections: ReportPdfSection[] = [
      {
        heading: "Son Tahsilatlar",
        description: filterDesc,
        // Ekranda ilk 20 satır gösteriliyor; tam liste Excel'de.
        note:
          rows.length > recentRows.length
            ? `${recentRows.length} / ${rows.length} satır gösteriliyor · Tam liste için Excel'e aktarın`
            : undefined,
        table: {
          columns: [
            { header: "Tarih" },
            { header: "Proje" },
            { header: "Daire" },
            { header: "Müşteri", width: 1.3 },
            { header: "Tutar", align: "right" },
            { header: "Ödeme Yöntemi" },
          ],
          rows: recentRows.map((r) => [
            r.date.toLocaleDateString("tr-TR"),
            r.projectName,
            r.isOrtak
              ? `${r.unitNo} (Ortak)${r.contractNumber ? ` · Sözleşme ${r.contractNumber}` : ""}`
              : r.unitNo,
            r.customerName,
            formatMoneyPairText(r.amountEur, EUR, r.contractAmount, r.currency),
            r.paymentMethod === "BANKA" ? "Banka" : "Nakit",
          ]),
        },
      },
      {
        heading: "Ay Bazlı Gerçekleşen Tahsilat",
        description: filterDesc,
        chart: await captureChart(monthlyChartRef.current),
        table: {
          columns: [{ header: "Ay" }, { header: "Tutar", align: "right" }],
          rows: monthlyChartData.map((m) => [m.label, formatEUR(m.totalEur)]),
        },
      },
    ];

    return { title: "Gerçekleşen Tahsilat Raporu", sections };
  }

  function handlePdfExport() {
    exportPdf(buildPdfModel, "gerceklesen-tahsilat-raporu.pdf");
  }

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Gerçekleşen Tahsilatlar",
          rows: rows.map((r) => ({
            Tarih: r.date.toLocaleDateString("tr-TR"),
            Proje: r.projectName,
            Daire: r.isOrtak
              ? `${r.unitNo} (Ortak)${r.contractNumber ? ` · Sözleşme ${r.contractNumber}` : ""}`
              : r.unitNo,
            Müşteri: r.customerName,
            Tutar: r.amountEur,
            // Çoklu para birimi: borçtan düşen tutar, sözleşme biriminde (EUR'da aynı).
            "Para Birimi": r.currency,
            "Sözleşme Para Birimi Tutarı": r.contractAmount,
            "Ödeme Yöntemi": r.paymentMethod === "BANKA" ? "Banka" : "Nakit",
          })),
          currencyColumns: ["Tutar"],
          numberColumns: ["Sözleşme Para Birimi Tutarı"],
        },
        {
          name: "Aylık Toplam",
          rows: monthlyChartData.map((m) => ({ Ay: m.label, Tutar: m.totalEur })),
          currencyColumns: ["Tutar"],
        },
      ],
      "gerceklesen-tahsilat-raporu.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Fiilen gerçekleşen tahsilatların proje ve tarih bazlı dökümü.
        </p>
        <ExportButtons
          onExcel={handleExport}
          onPdf={handlePdfExport}
          isPdfLoading={isExporting}
        />
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Son Tahsilatlar
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select value={projectId} onValueChange={(v) => setProjectId(v ?? ALL)}>
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v: string) =>
                      v === ALL
                        ? "Tümü"
                        : projectOptions.find((p) => p.id === v)?.name ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Tümü</SelectItem>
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
              <Select value={dateRange} onValueChange={(v) => setDateRange(v ?? "6")}>
                <SelectTrigger className="w-36">
                  <SelectValue>
                    {(v: string) =>
                      DATE_RANGE_OPTIONS.find((o) => o.value === v)?.label ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {DATE_RANGE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {dateRange === "manual" && (
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Başlangıç</span>
              <DatePicker
                value={manualFrom}
                onChange={setManualFrom}
                placeholder="Başlangıç"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Bitiş</span>
              <DatePicker value={manualTo} onChange={setManualTo} placeholder="Bitiş" />
            </div>
          </div>
        )}

        <label className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox
            checked={showOverdueBadge}
            onCheckedChange={(v) => setShowOverdueBadge(v === true)}
          />
          Geçmiş borç göstergesini etkinleştir
        </label>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Proje</TableHead>
              <TableHead>Daire</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Tutar</TableHead>
              <TableHead>Ödeme Yöntemi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  <EmptyState
                    icon={Wallet}
                    title="Tahsilat bulunamadı"
                    description="Seçili filtrelere uyan bir tahsilat bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {recentRows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.date.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell>{r.projectName}</TableCell>
                <TableCell>
                  {r.isOrtak ? (
                    <span>
                      {r.unitNo}{" "}
                      <span className="text-muted-foreground">(Ortak)</span>
                      {r.contractNumber && (
                        <span className="text-xs text-muted-foreground">
                          {" "}· Sözleşme {r.contractNumber}
                        </span>
                      )}
                    </span>
                  ) : (
                    r.unitNo
                  )}
                </TableCell>
                <TableCell className="font-medium">
                  <div className="flex flex-wrap items-center gap-2">
                    {r.customerName}
                    {showOverdueBadge && r.overdueAmountEur > 0 && (
                      <Badge variant="destructive" className="whitespace-nowrap">
                        <Money value={r.overdueAmountEur} /> geçmiş borcu bulunmaktadır
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <EurWithContract eur={r.amountEur} value={r.contractAmount} currency={r.currency} />
                </TableCell>
                <TableCell>{r.paymentMethod === "BANKA" ? "Banka" : "Nakit"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Ay Bazlı Gerçekleşen Tahsilat
          </h2>
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Seçili filtrelere göre ay bazında gerçekleşen tahsilat tutarı (€).
        </p>
        <div ref={monthlyChartRef}>
        {viewMode === "list" ? (
          <ChartDataTable
            columns={[
              { key: "label", header: "Ay" },
              {
                key: "totalEur",
                header: "Tutar",
                align: "right",
                format: (row) => formatEUR(Number(row.totalEur)),
              },
            ]}
            rows={monthlyChartData}
          />
        ) : (
          <motion.div
            key={viewMode}
            variants={fadeInUp}
            initial="hidden"
            animate="show"
            style={{ width: "100%", height: 300 }}
          >
            <ResponsiveContainer>
              {viewMode === "bar" ? (
                <BarChart data={monthlyChartData}>
                  <defs>
                    <linearGradient
                      id={`realized-fill-${gradientId}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={CHART_BLUE} stopOpacity={0.35} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    fontSize={10}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis fontSize={11} tickFormatter={(v) => formatEUR(v)} width="auto" />
                  <Tooltip
                    content={<ChartTooltip valueFormatter={(v) => formatEUR(v)} />}
                  />
                  <Bar
                    dataKey="totalEur"
                    name="Gerçekleşen Tahsilat"
                    fill={`url(#realized-fill-${gradientId})`}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive
                    animationDuration={600}
                  />
                </BarChart>
              ) : (
                <LineChart data={monthlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    fontSize={10}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis fontSize={11} tickFormatter={(v) => formatEUR(v)} width="auto" />
                  <Tooltip
                    content={<ChartTooltip valueFormatter={(v) => formatEUR(v)} />}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalEur"
                    name="Gerçekleşen Tahsilat"
                    stroke={CHART_BLUE}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: CHART_BLUE }}
                    activeDot={{ r: 7 }}
                    isAnimationActive
                    animationDuration={600}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </motion.div>
        )}
        </div>
      </div>
    </div>
  );
}
