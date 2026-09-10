"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Building2,
  HandCoins,
  LayoutDashboard,
  Percent,
  ReceiptText,
  Tag,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { CollectionProgressBar } from "@/components/ui/collection-progress-bar";
import { PageHeader } from "@/components/layout/page-header";
import { FadeIn } from "@/components/ui/fade-in";
import { staggerContainer, staggerItem } from "@/lib/motion";
import { cn } from "@/lib/utils";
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
import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  computeRealizedCollections,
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
  const router = useRouter();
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
  const cancelledSalesCount = useMemo(
    () => filteredSales.filter((s) => s.status === "IPTAL").length,
    [filteredSales]
  );
  const perProject = useMemo(
    () => computePerProjectDashboardSummary(aktifSales),
    [aktifSales]
  );
  const recentSales = useMemo(
    () =>
      [...aktifSales]
        .sort((a, b) => b.contractDate.getTime() - a.contractDate.getTime())
        .slice(0, 10),
    [aktifSales]
  );
  const recentCollections = useMemo(
    () => computeRealizedCollections(aktifSales).slice(0, 10),
    [aktifSales]
  );

  const cards: {
    label: string;
    value: number;
    eur?: boolean;
    destructive?: boolean;
    icon: LucideIcon;
  }[] = [
    { label: "Toplam Satış Adedi", value: totals.totalSalesCount, icon: Building2 },
    {
      label: "İptal Edilen Satış Adedi",
      value: cancelledSalesCount,
      destructive: cancelledSalesCount > 0,
      icon: XCircle,
    },
    { label: "Toplam Gelir", value: totals.totalRevenueEur, eur: true, icon: TrendingUp },
    { label: "Tahsil Edilen", value: totals.totalCollectedEur, eur: true, icon: Wallet },
    { label: "Kalan Alacak", value: totals.totalRemainingEur, eur: true, icon: ReceiptText },
    {
      label: "Vadesi Geçmiş Tutar",
      value: totals.totalOverdueEur,
      eur: true,
      destructive: totals.totalOverdueEur > 0,
      icon: AlertTriangle,
    },
    { label: "Toplam Liste Fiyatı", value: totals.totalListPriceEur, eur: true, icon: Tag },
    { label: "Toplam İndirim Tutarı", value: totals.totalDiscountEur, eur: true, icon: Percent },
    { label: "Toplam Komisyon", value: totals.totalCommissionEur, eur: true, icon: HandCoins },
    { label: "Toplam Baz Fiyat", value: totals.totalBasePriceEur, eur: true, icon: Banknote },
  ];

  const percent = totals.collectedPercent;

  return (
    <div className="text-foreground">
      <div className="space-y-6">
        <FadeIn>
          <PageHeader
            icon={LayoutDashboard}
            title="Genel Bakış"
            description="Projelerinize genel bakış ve finansal özet."
            actions={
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
            }
          />
        </FadeIn>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          {cards.map((c) => (
            <motion.div key={c.label} variants={staggerItem}>
              <div className="card-surface p-4 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                      c.destructive
                        ? "border-danger-border bg-danger-bg text-danger-text"
                        : "border-border bg-muted text-muted-foreground"
                    )}
                  >
                    <c.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium tracking-[0.03em] text-muted-foreground uppercase">
                      {c.label}
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-sm font-semibold tabular-nums",
                        c.eur && "font-money",
                        c.destructive ? "text-danger-text" : "text-foreground"
                      )}
                    >
                      <AnimatedCounter
                        value={c.value}
                        formatter={c.eur ? formatEUR : undefined}
                      />
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </motion.div>

        <FadeIn delay={0.15} className="glass-panel p-5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">
              Tahsilat Durumu
            </span>
            <span
              className={
                "text-xl font-semibold tabular-nums " +
                (percent >= 75
                  ? "text-foreground"
                  : percent >= 40
                    ? "text-muted-foreground"
                    : "text-danger-text")
              }
            >
              %<AnimatedCounter value={percent} />
            </span>
          </div>
          <CollectionProgressBar percent={percent} />
        </FadeIn>

        <FadeIn delay={0.2} className="glass-panel p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Proje Bazlı Özet
          </h2>
          <Table className="text-sm">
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
                  <TableCell><Money value={p.totalRevenueEur} /></TableCell>
                  <TableCell>%{p.collectedPercent}</TableCell>
                  <TableCell><Money value={p.remainingEur} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </FadeIn>

        <div className="grid gap-4 xl:grid-cols-2">
        <FadeIn delay={0.25} className="glass-panel p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Son Yapılan Satışlar
          </h2>
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Sözleşme Tarihi</TableHead>
                <TableHead>Proje ve Daire No</TableHead>
                <TableHead>Müşteri</TableHead>
                <TableHead>Satış Temsilcisi</TableHead>
                <TableHead>Satış Fiyatı</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentSales.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5}>
                    <EmptyState
                      icon={ReceiptText}
                      title="Henüz satış yok"
                      description="Yeni bir satış oluşturulduğunda burada listelenecek."
                    />
                  </TableCell>
                </TableRow>
              )}
              {recentSales.map((s) => (
                <TableRow
                  key={s.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() =>
                    router.push(s.contractId ? `/sozlesmeler/${s.contractId}` : "/satislar")
                  }
                >
                  <TableCell>{s.contractDate.toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell className="font-medium">
                    {s.projectName} — {s.unitNo}
                  </TableCell>
                  <TableCell className="font-medium">{s.customerName}</TableCell>
                  <TableCell>{s.salesManagerName ?? "—"}</TableCell>
                  <TableCell><Money value={s.salePriceEur} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </FadeIn>

        <FadeIn delay={0.3} className="glass-panel p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Son Yapılan Tahsilatlar
          </h2>
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Tarih</TableHead>
                <TableHead>Proje ve Daire No</TableHead>
                <TableHead>Müşteri</TableHead>
                <TableHead>Satış Temsilcisi</TableHead>
                <TableHead>Tutar</TableHead>
                <TableHead>Ödeme Yöntemi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentCollections.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      icon={Wallet}
                      title="Henüz tahsilat yok"
                      description="Yeni bir tahsilat kaydedildiğinde burada listelenecek."
                    />
                  </TableCell>
                </TableRow>
              )}
              {recentCollections.map((c) => (
                <TableRow
                  key={c.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() =>
                    router.push(c.contractId ? `/sozlesmeler/${c.contractId}` : "/satislar")
                  }
                >
                  <TableCell>{c.date.toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell className="font-medium">
                    {c.projectName} — {c.unitNo}
                    {c.isOrtak && (
                      <span className="text-muted-foreground"> (Ortak)</span>
                    )}
                  </TableCell>
                  <TableCell className="font-medium">{c.customerName}</TableCell>
                  <TableCell>{c.salesManagerName ?? "—"}</TableCell>
                  <TableCell><Money value={c.amountEur} /></TableCell>
                  <TableCell>
                    {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </FadeIn>
        </div>
      </div>
    </div>
  );
}
