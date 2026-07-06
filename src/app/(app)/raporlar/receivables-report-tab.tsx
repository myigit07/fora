"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { CHART_AQUA, CHART_BLUE } from "./chart-colors";
import { ToggleableChart } from "./toggleable-chart";
import {
  computeOverdueCustomers,
  computePerProjectReceivables,
  computeUpcomingCollections,
  computeYearEndCashFlow,
  computeYearlyExpectedCollections,
  type SaleForReports,
} from "./aggregations";

const OVERDUE_RANGE_OPTIONS = [
  { value: "1", label: "Son 1 Ay" },
  { value: "2", label: "Son 2 Ay" },
  { value: "6", label: "Son 6 Ay" },
  { value: "all", label: "Tüm Zamanlar" },
] as const;

function monthsAgo(months: number) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d;
}

export function ReceivablesReportTab({ sales }: { sales: SaleForReports[] }) {
  const [overdueRange, setOverdueRange] = useState<string>("all");

  const perProjectReceivables = useMemo(
    () => computePerProjectReceivables(sales),
    [sales]
  );
  const upcomingCollections = useMemo(
    () => computeUpcomingCollections(sales, 12),
    [sales]
  );
  const yearlyExpected = useMemo(
    () => computeYearlyExpectedCollections(sales),
    [sales]
  );
  const yearEndCashFlow = useMemo(() => computeYearEndCashFlow(sales), [sales]);
  const overdueSinceDate = useMemo(
    () => (overdueRange === "all" ? undefined : monthsAgo(Number(overdueRange))),
    [overdueRange]
  );
  const overdueCustomers = useMemo(
    () => computeOverdueCustomers(sales, overdueSinceDate),
    [sales, overdueSinceDate]
  );

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Proje Bazlı Alacak",
          rows: perProjectReceivables.map((p) => ({
            Proje: p.projectName,
            "Toplam Alacak": p.totalReceivable,
            "Tahsil Edilen": p.collected,
            Kalan: p.remaining,
            "Vadesi Geçmiş": p.overdue,
          })),
        },
        {
          name: "Beklenen Tahsilatlar",
          rows: upcomingCollections.map((u) => ({ Ay: u.label, Tutar: u.amount })),
        },
        {
          name: "Yıl Bazlı Beklenen Tahsilat",
          rows: yearlyExpected.map((y) => ({ Yıl: y.year, Tutar: y.amount })),
        },
        {
          name: "Tahsilat Vadesi Geçmiş Müşteriler",
          rows: overdueCustomers.map((c) => ({
            Müşteri: c.customerName,
            Proje: c.projectName,
            Daire: c.unitNo,
            "Vadesi Geçmiş Tutar": c.overdueAmountEur,
          })),
        },
        {
          name: "Kümülatif Nakit Akışı",
          rows: yearEndCashFlow.map((y) => ({
            Ay: y.label,
            "Kümülatif Tutar": y.cumulativeAmount,
          })),
        },
      ],
      "tahsilat-alacak-raporlari.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Proje bazlı alacak durumu, beklenen tahsilat takvimi ve vadesi geçmiş
          bakiyeler.
        </p>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Excel&apos;e Aktar
        </Button>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
          Proje Bazlı Alacak Durumu
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Toplam Alacak</TableHead>
              <TableHead>Tahsil Edilen</TableHead>
              <TableHead>Kalan</TableHead>
              <TableHead>Vadesi Geçmiş</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perProjectReceivables.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {perProjectReceivables.map((p) => (
              <TableRow key={p.projectName}>
                <TableCell className="font-medium">{p.projectName}</TableCell>
                <TableCell>{formatEUR(p.totalReceivable)}</TableCell>
                <TableCell>{formatEUR(p.collected)}</TableCell>
                <TableCell>{formatEUR(p.remaining)}</TableCell>
                <TableCell className={p.overdue > 0 ? "text-destructive" : ""}>
                  {formatEUR(p.overdue)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card-surface p-5">
          <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
            Önümüzdeki 12 Ay — Beklenen Tahsilatlar
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Ödenmemiş taksitlerin vade ayına göre dağılımı.
          </p>
          <ToggleableChart
            data={upcomingCollections}
            dataKey="amount"
            name="Beklenen Tahsilat"
            color={CHART_BLUE}
            angledLabels
            valueFormatter={(v) => formatEUR(v)}
          />
        </div>

        <div className="card-surface p-5">
          <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
            Yıl Sonuna Kadar Kümülatif Nakit Akışı
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            {new Date().getFullYear()} yılı sonuna kadar birikmiş beklenen tahsilat.
          </p>
          {yearEndCashFlow.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Yıl sonuna kadar taksit bulunmuyor.
            </p>
          ) : (
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <AreaChart data={yearEndCashFlow}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    fontSize={9}
                    interval={0}
                    angle={-35}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis fontSize={11} tickFormatter={(v) => formatEUR(v)} width={60} />
                  <Tooltip formatter={(value) => formatEUR(Number(value))} />
                  <Area
                    type="monotone"
                    dataKey="cumulativeAmount"
                    name="Kümülatif Tahsilat"
                    stroke={CHART_AQUA}
                    fill={CHART_AQUA}
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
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
                <TableCell>{formatEUR(y.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-sm font-semibold text-primary">
            Tahsilat Vadesi Geçmiş Müşteriler
          </h2>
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
            {overdueCustomers.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  Vadesi geçmiş ödeme bulunmuyor.
                </TableCell>
              </TableRow>
            )}
            {overdueCustomers.map((c, i) => (
              <TableRow key={i}>
                <TableCell className="font-medium">{c.customerName}</TableCell>
                <TableCell>{c.projectName}</TableCell>
                <TableCell>{c.unitNo}</TableCell>
                <TableCell className="text-destructive">
                  {formatEUR(c.overdueAmountEur)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
