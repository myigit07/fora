"use client";
import Link from "next/link";

import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { DatePicker } from "@/components/ui/date-picker";
import { formatEUR } from "@/lib/format";
import { EurWithContract, Money } from "@/components/ui/money";
import { EUR, formatMoneyPairText } from "@/lib/money";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import type {
  ReportPdfModel,
  ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";
import { CHART_BLUE } from "./chart-colors";
import { ToggleableChart } from "./toggleable-chart";
import { ChartDataTable } from "./report-data-table";
import { ExportButtons } from "./export-buttons";
import { useReportPdfExport } from "./use-report-pdf-export";
import { captureChart } from "./chart-to-png";
import {
  buildOverdueCommentary,
  computeOverdueContracts,
  computeExpectedCollectionsByRange,
  computeOverdueCustomers,
  computePerProjectReceivables,
  computeYearlyExpectedCollections,
  type SaleForReports,
} from "./aggregations";

const ALL = "__all__";

// Vadesi geçmiş listesi varsayılan olarak ilk 15 satırı gösterir; "Devamını Gör"
// her tıklamada 15 satır daha açar.
const OVERDUE_PAGE_SIZE = 15;

const OVERDUE_RANGE_OPTIONS = [
  { value: "1", label: "Son 1 Ay" },
  { value: "2", label: "Son 2 Ay" },
  { value: "6", label: "Son 6 Ay" },
  { value: "all", label: "Tüm Zamanlar" },
] as const;

const PERIOD_OPTIONS = [
  { value: "1", label: "1 Ay" },
  { value: "3", label: "3 Ay" },
  { value: "6", label: "6 Ay" },
  { value: "10", label: "10 Ay" },
  { value: "12", label: "12 Ay" },
  { value: "24", label: "2 Yıl" },
  { value: "36", label: "3 Yıl" },
  { value: "all", label: "Tüm Zamanlar" },
  { value: "manual", label: "Manuel Aralık" },
] as const;

function monthsAgo(months: number) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d;
}

export function ReceivablesReportTab({ sales }: { sales: SaleForReports[] }) {
  const [overdueRange, setOverdueRange] = useState<string>("all");
  const [overdueProjectId, setOverdueProjectId] = useState<string>(ALL);
  const [expectedProjectId, setExpectedProjectId] = useState<string>(ALL);
  const [period, setPeriod] = useState<string>("12");
  const [manualFrom, setManualFrom] = useState<Date | undefined>();
  const [manualTo, setManualTo] = useState<Date | undefined>();

  // Ay Bazlı Beklenen Tahsilatlar grafiğini PDF için yakalar. Grafik her zaman
  // ekranda (Satış Raporları R3 deseni: sol grafik + sağ liste), o yüzden
  // captureChart daima geçerli bir PNG döner.
  const expectedChartRef = useRef<HTMLDivElement>(null);
  const { exportPdf, isExporting } = useReportPdfExport();

  const projectOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const s of sales) byId.set(s.projectId, s.projectName);
    return Array.from(byId.entries()).map(([id, name]) => ({ id, name }));
  }, [sales]);

  const perProjectReceivables = useMemo(
    () => computePerProjectReceivables(sales),
    [sales]
  );
  const yearlyExpected = useMemo(
    () => computeYearlyExpectedCollections(sales),
    [sales]
  );
  const overdueSinceDate = useMemo(
    () => (overdueRange === "all" ? undefined : monthsAgo(Number(overdueRange))),
    [overdueRange]
  );
  const overdueSales = useMemo(
    () =>
      overdueProjectId === ALL
        ? sales
        : sales.filter((s) => s.projectId === overdueProjectId),
    [sales, overdueProjectId]
  );
  const overdueCustomers = useMemo(
    () => computeOverdueCustomers(overdueSales, overdueSinceDate),
    [overdueSales, overdueSinceDate]
  );
  // Sözleşme-consolidated overdue (sums a contract's daireler into one row).
  const overdueContracts = useMemo(
    () => computeOverdueContracts(overdueSales, overdueSinceDate),
    [overdueSales, overdueSinceDate]
  );
  // Overdue grouping view: "contract" (default) consolidates by Sözleşme No;
  // "customer" keeps the per-apartment/per-customer breakdown.
  const [overdueView, setOverdueView] = useState<"contract" | "customer">("contract");
  // Text filters (contains, tr-locale, case-insensitive). Daire No matches the
  // COMBINED unit list in Sözleşme Bazlı view, so "D23" surfaces a "D23, D38" row.
  const [overdueCustomerQuery, setOverdueCustomerQuery] = useState("");
  const [overdueUnitQuery, setOverdueUnitQuery] = useState("");
  const [overdueVisible, setOverdueVisible] = useState(OVERDUE_PAGE_SIZE);

  const overdueCustomerNeedle = overdueCustomerQuery.trim().toLocaleLowerCase("tr");
  const overdueUnitNeedle = overdueUnitQuery.trim().toLocaleLowerCase("tr");

  // Reset pagination whenever the active filter set changes so "Devamını Gör"
  // always starts from the first page of the new result. React's sanctioned
  // "adjust state during render" pattern (no effect, no extra commit).
  const overdueFilterKey = `${overdueView}|${overdueCustomerNeedle}|${overdueUnitNeedle}|${overdueProjectId}|${overdueRange}`;
  const [prevOverdueFilterKey, setPrevOverdueFilterKey] = useState(overdueFilterKey);
  if (overdueFilterKey !== prevOverdueFilterKey) {
    setPrevOverdueFilterKey(overdueFilterKey);
    setOverdueVisible(OVERDUE_PAGE_SIZE);
  }

  const filteredOverdueCustomers = useMemo(
    () =>
      overdueCustomers.filter(
        (c) =>
          (overdueCustomerNeedle === "" ||
            c.customerName.toLocaleLowerCase("tr").includes(overdueCustomerNeedle)) &&
          (overdueUnitNeedle === "" ||
            c.unitNo.toLocaleLowerCase("tr").includes(overdueUnitNeedle))
      ),
    [overdueCustomers, overdueCustomerNeedle, overdueUnitNeedle]
  );
  const filteredOverdueContracts = useMemo(
    () =>
      overdueContracts.filter(
        (c) =>
          (overdueCustomerNeedle === "" ||
            c.customerNames.toLocaleLowerCase("tr").includes(overdueCustomerNeedle)) &&
          (overdueUnitNeedle === "" ||
            c.unitNos.toLocaleLowerCase("tr").includes(overdueUnitNeedle))
      ),
    [overdueContracts, overdueCustomerNeedle, overdueUnitNeedle]
  );

  const overdueRowCount =
    overdueView === "contract"
      ? filteredOverdueContracts.length
      : filteredOverdueCustomers.length;
  const visibleOverdueContracts = filteredOverdueContracts.slice(0, overdueVisible);
  const visibleOverdueCustomers = filteredOverdueCustomers.slice(0, overdueVisible);

  const expectedSales = useMemo(
    () =>
      expectedProjectId === ALL
        ? sales
        : sales.filter((s) => s.projectId === expectedProjectId),
    [sales, expectedProjectId]
  );
  const expectedRange = useMemo(() => {
    if (period === "all") return { start: undefined, end: undefined };
    if (period === "manual") return { start: manualFrom, end: manualTo };
    const months = Number(period);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + months - 1, 1);
    return { start, end };
  }, [period, manualFrom, manualTo]);
  const expectedCollections = useMemo(
    () =>
      computeExpectedCollectionsByRange(
        expectedSales,
        expectedRange.start,
        expectedRange.end
      ),
    [expectedSales, expectedRange]
  );

  const projectNameOf = (id: string) =>
    id === ALL ? "Tümü" : projectOptions.find((p) => p.id === id)?.name ?? id;

  async function buildPdfModel(): Promise<ReportPdfModel> {
    const expectedProjectLabel = projectNameOf(expectedProjectId);
    const expectedPeriodLabel =
      PERIOD_OPTIONS.find((o) => o.value === period)?.label ?? period;
    const overdueViewLabel =
      overdueView === "contract" ? "Sözleşme Bazlı" : "Daire / Müşteri Bazlı";
    const overdueRangeLabel =
      OVERDUE_RANGE_OPTIONS.find((o) => o.value === overdueRange)?.label ?? overdueRange;
    const overdueDescParts = [
      `Görünüm: ${overdueViewLabel}`,
      `Proje: ${projectNameOf(overdueProjectId)}`,
      `Aralık: ${overdueRangeLabel}`,
    ];
    if (overdueCustomerQuery.trim())
      overdueDescParts.push(`Müşteri: "${overdueCustomerQuery.trim()}"`);
    if (overdueUnitQuery.trim())
      overdueDescParts.push(`Daire: "${overdueUnitQuery.trim()}"`);

    const overdueVisibleCount =
      overdueView === "contract"
        ? visibleOverdueContracts.length
        : visibleOverdueCustomers.length;
    const overdueNote =
      overdueRowCount > overdueVisibleCount
        ? `${overdueVisibleCount} / ${overdueRowCount} satır gösteriliyor · Tam liste için Excel'e aktarın`
        : undefined;

    const overdueSection: ReportPdfSection =
      overdueView === "contract"
        ? {
            heading: "Tahsilat Vadesi Geçmiş Müşteriler",
            description: overdueDescParts.join(" · "),
            note: overdueNote,
            table: {
              columns: [
                { header: "Sözleşme No" },
                { header: "Müşteri(ler)", width: 1.4 },
                { header: "Daire(ler)" },
                { header: "Vadesi Geçmiş Tutar", align: "right" },
                { header: "Kalan Bakiye", align: "right" },
              ],
              rows: visibleOverdueContracts.map((c) => [
                c.contractNumber,
                c.customerNames,
                c.unitNos,
                formatMoneyPairText(c.overdueAmountEur, EUR, c.overdueAmount, c.currency),
                formatMoneyPairText(c.remainingEur, EUR, c.remaining, c.currency),
              ]),
            },
          }
        : {
            heading: "Tahsilat Vadesi Geçmiş Müşteriler",
            description: overdueDescParts.join(" · "),
            note: overdueNote,
            table: {
              columns: [
                { header: "Müşteri", width: 1.3 },
                { header: "Proje" },
                { header: "Daire" },
                { header: "Vadesi Geçmiş Tutar", align: "right" },
              ],
              rows: visibleOverdueCustomers.map((c) => [
                c.customerName,
                c.projectName,
                c.unitNo,
                formatMoneyPairText(c.overdueAmountEur, EUR, c.overdueAmount, c.currency),
              ]),
            },
          };

    const sections: ReportPdfSection[] = [
      {
        heading: "Proje Bazlı Alacak Durumu",
        table: {
          columns: [
            { header: "Proje" },
            { header: "Toplam Alacak", align: "right" },
            { header: "Tahsil Edilen", align: "right" },
            { header: "Kur Farkı", align: "right" },
            { header: "Kalan", align: "right" },
            { header: "Vadesi Geçmiş", align: "right" },
          ],
          rows: perProjectReceivables.map((p) => [
            p.projectName,
            formatEUR(p.totalReceivable),
            formatEUR(p.collected),
            formatEUR(p.fxDiff),
            formatEUR(p.remaining),
            formatEUR(p.overdue),
          ]),
        },
      },
      {
        heading: "Ay Bazlı Beklenen Tahsilatlar",
        description: `Proje: ${expectedProjectLabel} · Aralık: ${expectedPeriodLabel}`,
        chart: await captureChart(expectedChartRef.current),
        table: {
          columns: [
            { header: "Ay" },
            { header: "Beklenen Tahsilat", align: "right" },
          ],
          rows: expectedCollections.map((u) => [u.label, formatEUR(u.amount)]),
        },
      },
      {
        heading: "Yıl Bazlı Beklenen Tahsilat",
        table: {
          columns: [
            { header: "Yıl" },
            { header: "Toplam Beklenen Tahsilat", align: "right" },
          ],
          rows: yearlyExpected.map((y) => [y.year, formatEUR(y.amount)]),
        },
      },
      overdueSection,
    ];

    return { title: "Tahsilat & Alacak Raporları", sections };
  }

  function handlePdfExport() {
    exportPdf(buildPdfModel, "tahsilat-alacak-raporlari.pdf");
  }

  function handleExport() {
    // Vadesi Geçmiş: aktif görünüm (Sözleşme/Daire) + tüm aktif filtreler
    // (proje, zaman aralığı, Müşteri Adı, Daire No) — sayfalamadan bağımsız,
    // ekrandaki filtrelenmiş TÜM satırlar (görünen 15 değil).
    const overdueSheet =
      overdueView === "contract"
        ? {
            name: "Vadesi Geçmiş (Sözleşme)",
            rows: filteredOverdueContracts.map((c) => ({
              "Sözleşme No": c.contractNumber,
              "Müşteri(ler)": c.customerNames,
              "Daire(ler)": c.unitNos,
              "Vadesi Geçmiş Tutar": c.overdueAmountEur,
              "Kalan Bakiye": c.remainingEur,
              // Çoklu para birimi: aynı tutarlar sözleşme biriminde (EUR'da aynı).
              "Para Birimi": c.currency,
              "Vadesi Geçmiş Tutar (Sözleşme Para Birimi)": c.overdueAmount,
              "Kalan Bakiye (Sözleşme Para Birimi)": c.remaining,
            })),
            currencyColumns: ["Vadesi Geçmiş Tutar", "Kalan Bakiye"],
            numberColumns: [
              "Vadesi Geçmiş Tutar (Sözleşme Para Birimi)",
              "Kalan Bakiye (Sözleşme Para Birimi)",
            ],
          }
        : {
            name: "Vadesi Geçmiş (Daire)",
            rows: filteredOverdueCustomers.map((c) => ({
              Müşteri: c.customerName,
              Proje: c.projectName,
              Daire: c.unitNo,
              "Vadesi Geçmiş Tutar": c.overdueAmountEur,
              "Para Birimi": c.currency,
              "Sözleşme Para Birimi Tutarı": c.overdueAmount,
              Açıklama: buildOverdueCommentary(c),
            })),
            currencyColumns: ["Vadesi Geçmiş Tutar"],
            numberColumns: ["Sözleşme Para Birimi Tutarı"],
          };

    downloadWorkbook(
      [
        {
          name: "Proje Bazlı Alacak",
          rows: perProjectReceivables.map((p) => ({
            Proje: p.projectName,
            "Toplam Alacak": p.totalReceivable,
            "Tahsil Edilen": p.collected,
            "Kur Farkı": p.fxDiff,
            Kalan: p.remaining,
            "Vadesi Geçmiş": p.overdue,
          })),
          currencyColumns: [
            "Toplam Alacak",
            "Tahsil Edilen",
            "Kur Farkı",
            "Kalan",
            "Vadesi Geçmiş",
          ],
        },
        {
          name: "Ay Bazlı Beklenen Tahsilatlar",
          rows: expectedCollections.map((u) => ({ Ay: u.label, Tutar: u.amount })),
          currencyColumns: ["Tutar"],
        },
        {
          name: "Yıl Bazlı Beklenen Tahsilat",
          rows: yearlyExpected.map((y) => ({ Yıl: y.year, Tutar: y.amount })),
          currencyColumns: ["Tutar"],
        },
        overdueSheet,
      ],
      "tahsilat-alacak-raporlari.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Proje bazlı alacak durumu, beklenen tahsilat takvimi ve vadesi geçmiş
          bakiyeler.
        </p>
        <ExportButtons
          onExcel={handleExport}
          onPdf={handlePdfExport}
          isPdfLoading={isExporting}
        />
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Proje Bazlı Alacak Durumu
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Toplam Alacak</TableHead>
              <TableHead>Tahsil Edilen</TableHead>
              <TableHead>Kur Farkı</TableHead>
              <TableHead>Kalan</TableHead>
              <TableHead>Vadesi Geçmiş</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perProjectReceivables.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {perProjectReceivables.map((p) => (
              <TableRow key={p.projectName}>
                <TableCell className="font-medium">{p.projectName}</TableCell>
                <TableCell><Money value={p.totalReceivable} /></TableCell>
                <TableCell><Money value={p.collected} /></TableCell>
                <TableCell
                  className={
                    Math.round(p.fxDiff) > 0
                      ? "text-success-text"
                      : Math.round(p.fxDiff) < 0
                        ? "text-danger-text"
                        : ""
                  }
                >
                  <Money value={p.fxDiff} />
                </TableCell>
                <TableCell><Money value={p.remaining} /></TableCell>
                <TableCell className={p.overdue > 0 ? "text-destructive" : ""}>
                  <Money value={p.overdue} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {/* Karar 7 dipnotu. Eşitlik: Toplam Alacak = Tahsil Edilen − Kur Farkı + Kalan. */}
        <p className="mt-2 text-xs text-muted-foreground">
          Kalan tutarlar sözleşme kuruyla EUR&apos;ya çevrilir. Tahsil edilen tutarlar tahsilat günü
          kuruyladır; aradaki fark Kur Farkı&apos;dır (Toplam Alacak = Tahsil Edilen − Kur Farkı + Kalan).
        </p>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Ay Bazlı Beklenen Tahsilatlar
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select
                value={expectedProjectId}
                onValueChange={(v) => setExpectedProjectId(v ?? ALL)}
              >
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
              <Select value={period} onValueChange={(v) => setPeriod(v ?? "12")}>
                <SelectTrigger className="w-36">
                  <SelectValue>
                    {(v: string) =>
                      PERIOD_OPTIONS.find((o) => o.value === v)?.label ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PERIOD_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        {period === "manual" && (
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
        <p className="mb-3 text-xs text-muted-foreground">
          Ödenmemiş taksitlerin vade ayına göre dağılımı.
        </p>
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div ref={expectedChartRef}>
            <ToggleableChart
              data={expectedCollections}
              dataKey="amount"
              name="Beklenen Tahsilat"
              color={CHART_BLUE}
              angledLabels
              valueFormatter={(v) => formatEUR(v)}
              height={320}
            />
          </div>
          <ChartDataTable
            columns={[
              { key: "label", header: "Ay" },
              {
                key: "amount",
                header: "Beklenen Tahsilat",
                align: "right",
                format: (row) => formatEUR(Number(row.amount)),
              },
            ]}
            rows={expectedCollections}
          />
        </div>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Yıl Bazlı Beklenen Tahsilat
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Yıl</TableHead>
              <TableHead>Toplam Beklenen Tahsilat</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {yearlyExpected.length === 0 && (
              <TableRow>
                <TableCell colSpan={2} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {yearlyExpected.map((y) => (
              <TableRow key={y.year}>
                <TableCell className="font-medium">{y.year}</TableCell>
                <TableCell><Money value={y.amount} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Tahsilat Vadesi Geçmiş Müşteriler
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Görünüm</span>
              <Select
                value={overdueView}
                onValueChange={(v) => setOverdueView((v as "contract" | "customer") ?? "contract")}
              >
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v: string) => (v === "customer" ? "Daire / Müşteri Bazlı" : "Sözleşme Bazlı")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="contract">Sözleşme Bazlı</SelectItem>
                  <SelectItem value="customer">Daire / Müşteri Bazlı</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Müşteri Adı</span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={overdueCustomerQuery}
                  onChange={(e) => setOverdueCustomerQuery(e.target.value)}
                  placeholder="Ara..."
                  className="w-40 pl-8"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Daire No</span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={overdueUnitQuery}
                  onChange={(e) => setOverdueUnitQuery(e.target.value)}
                  placeholder="Ara..."
                  className="w-32 pl-8"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select
                value={overdueProjectId}
                onValueChange={(v) => setOverdueProjectId(v ?? ALL)}
              >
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
              <Select
                value={overdueRange}
                onValueChange={(v) => setOverdueRange(v ?? "all")}
              >
                <SelectTrigger className="w-36">
                  <SelectValue>
                    {(v: string) =>
                      OVERDUE_RANGE_OPTIONS.find((o) => o.value === v)?.label ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {OVERDUE_RANGE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        {overdueView === "contract" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sözleşme No</TableHead>
                <TableHead>Müşteri(ler)</TableHead>
                <TableHead>Daire(ler)</TableHead>
                <TableHead>Vadesi Geçmiş Tutar</TableHead>
                <TableHead>Kalan Bakiye</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOverdueContracts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Vadesi geçmiş ödeme bulunmuyor.
                  </TableCell>
                </TableRow>
              )}
              {visibleOverdueContracts.map((c) => (
                <TableRow key={c.contractId ?? c.unitNos}>
                  <TableCell className="font-medium">
                    {c.contractId ? (
                      <Link href={`/sozlesmeler/${c.contractId}`} className="hover:underline">
                        {c.contractNumber}
                      </Link>
                    ) : (
                      c.contractNumber
                    )}
                  </TableCell>
                  <TableCell>{c.customerNames}</TableCell>
                  <TableCell>{c.unitNos}</TableCell>
                  <TableCell className="text-destructive">
                    <EurWithContract eur={c.overdueAmountEur} value={c.overdueAmount} currency={c.currency} />
                  </TableCell>
                  <TableCell>
                    <EurWithContract eur={c.remainingEur} value={c.remaining} currency={c.currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Müşteri</TableHead>
                <TableHead>Proje</TableHead>
                <TableHead>Daire</TableHead>
                <TableHead>Vadesi Geçmiş Tutar</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOverdueCustomers.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground">
                    Vadesi geçmiş ödeme bulunmuyor.
                  </TableCell>
                </TableRow>
              )}
              {visibleOverdueCustomers.map((c, i) => (
                <TableRow key={i}>
                  <TableCell className="font-medium">{c.customerName}</TableCell>
                  <TableCell>{c.projectName}</TableCell>
                  <TableCell>{c.unitNo}</TableCell>
                  <TableCell className="text-destructive">
                    <EurWithContract eur={c.overdueAmountEur} value={c.overdueAmount} currency={c.currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {overdueRowCount > OVERDUE_PAGE_SIZE && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {Math.min(overdueVisible, overdueRowCount)} / {overdueRowCount} satır
              gösteriliyor
            </span>
            {overdueVisible < overdueRowCount && (
              <Button
                variant="outline"
                onClick={() =>
                  setOverdueVisible((v) => v + OVERDUE_PAGE_SIZE)
                }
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
