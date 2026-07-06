"use client";

import { useMemo, useState } from "react";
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
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { CATEGORICAL_PALETTE, CHART_AQUA, CHART_BLUE } from "./chart-colors";
import { ToggleableChart } from "./toggleable-chart";
import {
  computeApartmentTypeBreakdown,
  computeMonthlySales,
  computePerProjectSalesSummary,
  getAvailableYears,
  type SaleForReports,
} from "./aggregations";

export function SalesReportTab({ sales }: { sales: SaleForReports[] }) {
  const availableYears = useMemo(() => getAvailableYears(sales), [sales]);
  const [year, setYear] = useState(availableYears[0] ?? new Date().getFullYear());

  const monthlySales = useMemo(
    () => computeMonthlySales(sales, year),
    [sales, year]
  );
  const apartmentBreakdown = useMemo(
    () => computeApartmentTypeBreakdown(sales),
    [sales]
  );
  const perProjectSummary = useMemo(
    () => computePerProjectSalesSummary(sales),
    [sales]
  );

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Aylık Satışlar",
          rows: monthlySales.map((m) => ({
            Ay: m.label,
            Adet: m.count,
            Tutar: m.totalEur,
          })),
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

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card-surface p-5">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-heading text-sm font-semibold text-primary">
              Aylık Satış Adedi
            </h2>
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="w-24">
                <SelectValue>{(v: string) => v}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {availableYears.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            {year} yılı için ay bazında sözleşme adedi.
          </p>
          <ToggleableChart
            data={monthlySales}
            dataKey="count"
            name="Adet"
            color={CHART_BLUE}
          />
        </div>

        <div className="card-surface p-5">
          <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
            Aylık Satış Tutarı
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            {year} yılı için ay bazında toplam sözleşme tutarı (€).
          </p>
          <ToggleableChart
            data={monthlySales}
            dataKey="totalEur"
            name="Tutar"
            color={CHART_AQUA}
            valueFormatter={(v) => formatEUR(v)}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card-surface p-5">
          <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
            Daire Tipi Dağılımı
          </h2>
          {apartmentBreakdown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Veri yok.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={apartmentBreakdown}
                      dataKey="count"
                      nameKey="type"
                      innerRadius={45}
                      outerRadius={90}
                      paddingAngle={2}
                    >
                      {apartmentBreakdown.map((entry, index) => (
                        <Cell
                          key={entry.type}
                          fill={CATEGORICAL_PALETTE[index % CATEGORICAL_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, _name, item) => [
                        `${value} (%${item.payload.percent})`,
                        item.payload.type,
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2">
                {apartmentBreakdown.map((a, index) => (
                  <li key={a.type} className="flex items-center gap-2.5 text-sm">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          CATEGORICAL_PALETTE[index % CATEGORICAL_PALETTE.length],
                      }}
                    />
                    <span className="flex-1 font-medium text-foreground">
                      {a.type}
                    </span>
                    <span className="text-muted-foreground">{a.count} adet</span>
                    <span className="w-12 text-right font-semibold text-foreground">
                      %{a.percent.toLocaleString("tr-TR")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="card-surface p-5">
          <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
            Proje Bazlı Satış Özeti
          </h2>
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
                  <TableCell>{formatEUR(p.totalSalesEur)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
