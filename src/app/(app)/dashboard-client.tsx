"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Landmark,
  LayoutDashboard,
  Percent,
  PiggyBank,
  ReceiptText,
  Tag,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { CollectionProgressBar } from "@/components/ui/collection-progress-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { SpotlightCard } from "@/components/ui/spotlight-card";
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
    { label: "Toplam Gelir", value: totals.totalRevenueEur, eur: true, icon: Landmark },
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
    { label: "Toplam Komisyon", value: totals.totalCommissionEur, eur: true, icon: Users },
    { label: "Toplam Baz Fiyat", value: totals.totalBasePriceEur, eur: true, icon: PiggyBank },
  ];

  const percent = totals.collectedPercent;

  return (
    <div className="dark relative -m-4 min-h-[calc(100vh-3.5rem)] overflow-hidden bg-background px-4 pt-4 pb-8 text-foreground sm:-m-6 sm:px-6 sm:pt-6">
      <Spotlight className="opacity-80" />

      <div className="relative z-10 space-y-4">
        <FadeIn>
          <PageHeader
            icon={LayoutDashboard}
            title="Kontrol Paneli"
            titleClassName="text-gradient-gold"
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
              <SpotlightCard className="p-4">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      c.destructive
                        ? "bg-destructive/15 text-destructive"
                        : "bg-primary/15 text-primary"
                    )}
                  >
                    <c.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      {c.label}
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-base font-semibold tabular-nums",
                        c.destructive ? "text-destructive" : "text-foreground"
                      )}
                    >
                      <AnimatedCounter
                        value={c.value}
                        formatter={c.eur ? formatEUR : undefined}
                      />
                    </p>
                  </div>
                </div>
              </SpotlightCard>
            </motion.div>
          ))}
        </motion.div>

        <FadeIn delay={0.15} className="glass-panel p-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-heading text-sm font-semibold text-primary">
              Tahsilat Durumu
            </span>
            <span
              className={
                "text-xl font-bold tabular-nums " +
                (percent >= 75
                  ? "text-teal-300"
                  : percent >= 40
                    ? "text-amber-200"
                    : "text-rose-300")
              }
            >
              %<AnimatedCounter value={percent} />
            </span>
          </div>
          <CollectionProgressBar percent={percent} />
        </FadeIn>

        <FadeIn delay={0.2} className="glass-panel p-4">
          <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
            Proje Bazlı Özet
          </h2>
          <Table className="text-xs [&_th]:text-[11px]">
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
        </FadeIn>

        <FadeIn delay={0.25} className="glass-panel p-4">
          <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
            Son Yapılan Satışlar
          </h2>
          <Table className="text-xs [&_th]:text-[11px]">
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
                <TableRow key={s.id} className="cursor-pointer hover:bg-white/5">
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
        </FadeIn>

        <FadeIn delay={0.3} className="glass-panel p-4">
          <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
            Son Yapılan Tahsilatlar
          </h2>
          <Table className="text-xs [&_th]:text-[11px]">
            <TableHeader>
              <TableRow>
                <TableHead>Proje</TableHead>
                <TableHead>Daire No</TableHead>
                <TableHead>Müşteri</TableHead>
                <TableHead>Tutar</TableHead>
                <TableHead>Tarih</TableHead>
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
                <TableRow key={c.id} className="cursor-pointer hover:bg-white/5">
                  <TableCell>
                    <Link
                      href={`/satislar/${c.saleId}`}
                      className="text-primary hover:underline"
                    >
                      {c.projectName}
                    </Link>
                  </TableCell>
                  <TableCell>{c.unitNo}</TableCell>
                  <TableCell className="font-medium">{c.customerName}</TableCell>
                  <TableCell>{formatEUR(c.amountEur)}</TableCell>
                  <TableCell>{c.date.toLocaleDateString("tr-TR")}</TableCell>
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
  );
}
