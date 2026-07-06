"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AnimatedCounter } from "@/components/ui/animated-counter";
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
import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  type SaleForReports,
} from "./raporlar/aggregations";

type ProjectOption = { id: string; name: string };

const ALL_PROJECTS = "all";

export function DashboardClient({
  sales,
  projects,
}: {
  sales: SaleForReports[];
  projects: ProjectOption[];
}) {
  const [projectId, setProjectId] = useState<string>(ALL_PROJECTS);

  const filteredSales = useMemo(
    () =>
      projectId === ALL_PROJECTS
        ? sales
        : sales.filter((s) => s.projectId === projectId),
    [sales, projectId]
  );
  const aktifSales = useMemo(
    () => filteredSales.filter((s) => s.status === "AKTIF"),
    [filteredSales]
  );
  const totals = useMemo(() => computeDashboardTotals(aktifSales), [aktifSales]);
  const perProject = useMemo(
    () => computePerProjectDashboardSummary(aktifSales),
    [aktifSales]
  );
  const recentSales = useMemo(
    () =>
      [...filteredSales]
        .sort((a, b) => b.contractDate.getTime() - a.contractDate.getTime())
        .slice(0, 10),
    [filteredSales]
  );

  const cards = [
    { label: "Toplam Satış Adedi", value: totals.totalSalesCount },
    { label: "Toplam Gelir", value: totals.totalRevenueEur, eur: true },
    { label: "Tahsil Edilen", value: totals.totalCollectedEur, eur: true },
    { label: "Kalan Alacak", value: totals.totalRemainingEur, eur: true },
    {
      label: "Vadesi Geçmiş Tutar",
      value: totals.totalOverdueEur,
      eur: true,
      destructive: totals.totalOverdueEur > 0,
    },
    { label: "Toplam Liste Fiyatı", value: totals.totalListPriceEur, eur: true },
    { label: "Toplam İndirim Tutarı", value: totals.totalDiscountEur, eur: true },
    { label: "Toplam Komisyon", value: totals.totalCommissionEur, eur: true },
    { label: "Toplam Baz Fiyat", value: totals.totalBasePriceEur, eur: true },
  ];

  const percent = totals.collectedPercent;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-gradient-primary">Kontrol Paneli</h1>
        <div className="w-full sm:w-64">
          <Select
            value={projectId}
            onValueChange={(v) => setProjectId(v ?? ALL_PROJECTS)}
          >
            <SelectTrigger className="w-full">
              <SelectValue>
                {(v: string | null) =>
                  !v || v === ALL_PROJECTS
                    ? "Tüm Projeler"
                    : projects.find((p) => p.id === v)?.name ?? "Tüm Projeler"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PROJECTS}>Tüm Projeler</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="card-surface p-4">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p
              className={`mt-1 text-lg font-semibold ${
                c.destructive ? "text-destructive" : "text-primary"
              }`}
            >
              <AnimatedCounter
                value={c.value}
                formatter={c.eur ? formatEUR : undefined}
              />
            </p>
          </div>
        ))}
      </div>

      <div className="card-surface p-4">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-sm font-semibold text-primary">
            Tahsilat Durumu
          </span>
          <span
            className={
              "text-2xl font-bold tabular-nums " +
              (percent >= 75
                ? "text-emerald-600 dark:text-emerald-400"
                : percent >= 40
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-red-600 dark:text-red-400")
            }
          >
            %<AnimatedCounter value={percent} />
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500 transition-all duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-primary">
          Proje Bazlı Özet
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Satış Adedi</TableHead>
              <TableHead>Toplam Gelir</TableHead>
              <TableHead>Tahsilat %</TableHead>
              <TableHead>Kalan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perProject.length === 0 && (
              <TableRow>
                <TableCell colSpan={5}>
                  <EmptyState
                    icon={BarChart3}
                    title="Veri yok"
                    description="Seçili proje için henüz özet veri bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {perProject.map((p) => (
              <TableRow key={p.projectName}>
                <TableCell className="font-medium">{p.projectName}</TableCell>
                <TableCell>{p.salesCount}</TableCell>
                <TableCell>{formatEUR(p.totalRevenueEur)}</TableCell>
                <TableCell>%{p.collectedPercent}</TableCell>
                <TableCell>{formatEUR(p.remainingEur)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-primary">
          Son Yapılan Satışlar
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Daire No</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
              <TableHead>Sözleşme Tarihi</TableHead>
              <TableHead>Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSales.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  <EmptyState
                    icon={ReceiptText}
                    title="Henüz satış yok"
                    description="Yeni bir satış oluşturulduğunda burada listelenecek."
                  />
                </TableCell>
              </TableRow>
            )}
            {recentSales.map((s) => (
              <TableRow key={s.id} className="cursor-pointer hover:bg-muted/50">
                <TableCell>
                  <Link
                    href={`/satislar/${s.id}`}
                    className="text-primary hover:underline"
                  >
                    {s.projectName}
                  </Link>
                </TableCell>
                <TableCell>{s.unitNo}</TableCell>
                <TableCell className="font-medium">{s.customerName}</TableCell>
                <TableCell>{formatEUR(s.salePriceEur)}</TableCell>
                <TableCell>{s.contractDate.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell>
                  <Badge variant={s.status === "AKTIF" ? "default" : "outline"}>
                    {s.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
