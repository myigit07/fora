"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Building2,
  HandCoins,
  Percent,
  ReceiptText,
  Tag,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { CollectionProgressBar } from "@/components/ui/collection-progress-bar";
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
import { formatEUR, formatPercent } from "@/lib/format";
import { EurWithContract, Money } from "@/components/ui/money";
import {
  computeDashboardTotals,
  computePerProjectDashboardSummary,
  computeRealizedCollections,
  type SaleForReports,
} from "./raporlar/aggregations";

type ProjectOption = { id: string; name: string };

const ALL_PROJECTS = "all";

// Kart tonu — rakamlar nötr kalır; ton yalnızca minik ikonun rengini belirler
// (renk her zaman etiketle desteklenir): brand = sessiz gri, success = tahsilat,
// danger = gecikme/iptal.
type CardTone = "brand" | "success" | "danger";

const CARD_ICON_TONE: Record<CardTone, string> = {
  brand: "text-muted-foreground/60",
  success: "text-success-text",
  danger: "text-danger-text",
};

// Ölçü referansı: bu sayfanın boyutları px ile sabit — masaüstü kök yazı boyutu
// (globals.css --app-desktop-root-font-size) küçüldüğünde çift küçülmesin.
// Tablolar: 12px metin (mobilde 11.5px), kısa başlık satırı, sıkı hücre dolgusu.
const COMPACT_TABLE =
  "text-[11.5px] md:text-[12px] [&_th]:h-[28px] [&_th]:bg-muted [&_th]:px-[8px] [&_th]:text-[11px] [&_td]:px-[8px] [&_td]:py-[6px]";

const PANEL = "rounded-lg border border-border bg-card px-[12px] py-[10px]";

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
    /** Ağırlıklı indirim oranı — tutarla aynı satırda, kartın sağ kenarında. */
    rate?: number;
    /** Kur farkı (EUR) — "Tahsil Edilen" kartında tutarın altında küçük satır. */
    fxDiff?: number;
    tone: CardTone;
    icon: LucideIcon;
  }[] = [
    // Üst sıra (soldan sağa). İndirim oranları toplamlardan (ağırlıklı) gelir.
    { label: "Toplam Liste Fiyatı (Brüt)", value: totals.totalListPriceGrossEur, eur: true, tone: "brand", icon: Tag },
    { label: "Toplam Liste Fiyatı (Net)", value: totals.totalListPriceNetEur, eur: true, tone: "brand", icon: Tag },
    { label: "Toplam Satış Fiyatı", value: totals.totalRevenueEur, eur: true, tone: "brand", icon: TrendingUp },
    { label: "Toplam Brüt İndirim Tutarı", value: totals.totalGrossDiscountEur, eur: true, rate: totals.grossDiscountRate, tone: "brand", icon: Percent },
    { label: "Toplam Net İndirim Tutarı", value: totals.totalNetDiscountEur, eur: true, rate: totals.netDiscountRate, tone: "brand", icon: Percent },
    { label: "Toplam Komisyon", value: totals.totalCommissionEur, eur: true, tone: "brand", icon: HandCoins },
    // Alt sıra (soldan sağa)
    { label: "Toplam Baz Fiyat", value: totals.totalBasePriceEur, eur: true, tone: "brand", icon: Banknote },
    // Tahsil Edilen = gerçek EUR (tahsilat günü kuru); altında Kur Farkı. Eşitlik:
    // Toplam Satış = Tahsil Edilen − Kur Farkı + Kalan Alacak.
    { label: "Tahsil Edilen", value: totals.totalCollectedEur, eur: true, fxDiff: totals.totalFxDiffEur, tone: "success", icon: Wallet },
    { label: "Kalan Alacak", value: totals.totalRemainingEur, eur: true, tone: "brand", icon: ReceiptText },
    { label: "Vadesi Geçmiş Tutar", value: totals.totalOverdueEur, eur: true, tone: "danger", icon: AlertTriangle },
    { label: "Toplam Satış Adedi", value: totals.totalSalesCount, tone: "brand", icon: Building2 },
    { label: "İptal Edilen Satış Adedi", value: cancelledSalesCount, tone: "danger", icon: XCircle },
  ];

  const percent = totals.collectedPercent;

  return (
    // Negatif margin + min-h (viewport − h-14 başlık): layout'un <main> alanını
    // baştan sona sıcak zeminle kaplar; sıcak tokenlar (.dashboard-warm) yalnızca
    // bu sayfaya ve açık temaya uygulanır. Koyu temada zemin şeffaf: diğer
    // sayfalardaki gibi <main>'in zemini görünür.
    <div className="dashboard-warm -m-[1.1429rem] min-h-[calc(100dvh-3.5rem)] bg-background dark:bg-transparent p-[1.1429rem] text-foreground lg:-m-[1.4286rem] lg:p-[1.4286rem]">
      <div className="space-y-[12px]">
        <div className="flex flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-heading text-[18px]/[28px] font-semibold tracking-[-0.015em]">Genel Bakış</h1>
            <p className="text-[12px]/[16px] text-muted-foreground">Projelerinize genel bakış ve finansal özet.</p>
          </div>
          <div className="w-full sm:w-[208px]">
            <Select value={projectId} onValueChange={(v) => setProjectId(v ?? ALL_PROJECTS)}>
              <SelectTrigger className="w-full bg-card data-[size=default]:h-[32px] pr-[8px] pl-[10px] text-[12px]/[16px] [&_svg]:size-[16px]">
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

        {/* Çizgi kenarlıklı kartlar: ince kenarlık + üstte ince mavi aksan çizgisi,
            minik ikon. İndirim oranı tutarın sağında, kartın sağ kenarına yaslı —
            ayrı satıra inmez, tüm kartlar eşit yükseklikte kalır. */}
        <div className="grid grid-cols-2 gap-[8px] sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {cards.map((c) => (
            <div
              key={c.label}
              className="rounded-md border border-border border-t-2 border-t-primary/55 bg-card px-[12px] py-[8px] transition-colors hover:border-primary/55"
            >
              <div className="flex items-start justify-between gap-[8px]">
                <p className="line-clamp-2 text-[11px] leading-tight text-muted-foreground">{c.label}</p>
                <c.icon className={cn("size-[12px] shrink-0", CARD_ICON_TONE[c.tone])} />
              </div>
              <div className="mt-[4px] flex items-baseline justify-between gap-[12px]">
                <span className={cn("text-[15px] font-medium tabular-nums", c.eur && "font-money")}>
                  {c.eur ? formatEUR(c.value) : c.value.toLocaleString("tr-TR")}
                </span>
                {c.rate !== undefined && (
                  <span
                    className="whitespace-nowrap text-[12px]/[16px] font-medium tabular-nums text-muted-foreground"
                    title="İndirim oranı"
                  >
                    {formatPercent(c.rate)}
                  </span>
                )}
              </div>
              {c.fxDiff !== undefined && (
                <p
                  className={cn(
                    "mt-[2px] text-[11px] leading-tight tabular-nums",
                    Math.round(c.fxDiff) > 0
                      ? "text-success-text"
                      : Math.round(c.fxDiff) < 0
                        ? "text-danger-text"
                        : "text-muted-foreground"
                  )}
                >
                  Kur Farkı{" "}
                  <span className="font-money">
                    {Math.round(c.fxDiff) > 0 ? "+" : Math.round(c.fxDiff) < 0 ? "−" : ""}
                    {formatEUR(Math.abs(c.fxDiff))}
                  </span>
                </p>
              )}
            </div>
          ))}
        </div>
        {/* Karar 7 dipnotu — raporlar ve Genel Bakış her zaman EUR. */}
        <p className="text-[11px] text-muted-foreground">
          Kalan tutarlar sözleşme kuruyla EUR&apos;ya çevrilir. Tahsil edilen tutarlar tahsilat
          günü kuruyladır; aradaki fark Kur Farkı&apos;dır.
        </p>

        <section className={PANEL}>
          <div className="mb-[6px] flex items-center justify-between text-[12px]/[16px]">
            <span className="font-semibold">Tahsilat Durumu</span>
            <span
              className={cn(
                "font-semibold tabular-nums",
                percent >= 75 ? "text-foreground" : percent >= 40 ? "text-muted-foreground" : "text-danger-text"
              )}
            >
              %{percent}
            </span>
          </div>
          <CollectionProgressBar percent={percent} className="h-[6px]" />
        </section>

        <section className={PANEL}>
          <h2 className="mb-[6px] text-[12px]/[16px] font-semibold">Proje Bazlı Özet</h2>
          <Table className={COMPACT_TABLE}>
            <TableHeader>
              <TableRow>
                <TableHead>Proje</TableHead>
                <TableHead>Satış Adedi</TableHead>
                <TableHead>Toplam Satış Fiyatı</TableHead>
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
        </section>

        <div className="grid gap-[12px] xl:grid-cols-2">
          <section className={PANEL}>
            <h2 className="mb-[6px] text-[12px]/[16px] font-semibold">Son Yapılan Satışlar</h2>
            <Table className={COMPACT_TABLE}>
              <TableHeader>
                <TableRow>
                  <TableHead>Sözleşme Tarihi</TableHead>
                  <TableHead>Proje ve Daire No</TableHead>
                  <TableHead>Müşteri</TableHead>
                  <TableHead>Güncel Satış Temsilcisi</TableHead>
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
                    <TableCell>{s.currentSalesRepNames ?? "—"}</TableCell>
                    {/* Yarım genişlik kompakt tablo: sözleşme tutarı alt satırda. */}
                    <TableCell>
                      <EurWithContract eur={s.salePriceEur} value={s.salePrice} currency={s.currency} stacked />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className={PANEL}>
            <h2 className="mb-[6px] text-[12px]/[16px] font-semibold">Son Yapılan Tahsilatlar</h2>
            <Table className={COMPACT_TABLE}>
              <TableHeader>
                <TableRow>
                  <TableHead>Tarih</TableHead>
                  <TableHead>Proje ve Daire No</TableHead>
                  <TableHead>Müşteri</TableHead>
                  <TableHead>Güncel Satış Temsilcisi</TableHead>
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
                      {c.isOrtak && <span className="text-muted-foreground"> (Ortak)</span>}
                    </TableCell>
                    <TableCell className="font-medium">{c.customerName}</TableCell>
                    <TableCell>{c.currentSalesRepNames ?? "—"}</TableCell>
                    <TableCell>
                      <EurWithContract eur={c.amountEur} value={c.contractAmount} currency={c.currency} stacked />
                    </TableCell>
                    <TableCell>{c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </div>
      </div>
    </div>
  );
}
