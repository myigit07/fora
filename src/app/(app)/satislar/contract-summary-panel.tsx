"use client";

import { Check, TriangleAlert } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/utils";

// Yeni Satış sihirbazının sağ "Sözleşme Özeti" paneli — YALNIZ GÖSTERİM. Değerleri
// ContractForm hazırlar (useWatch + mevcut livePlan); bu bileşen hiçbir alanı
// değiştirmez, validasyon tetiklemez. Sticky davranışı için bkz. satislar/yeni/
// page.tsx (sayfa bazlı main overflow kuralı). Hızlı Yeni Satış dialogunda
// gösterilmez (ContractForm `showSummary`).

export type ContractSummaryData = {
  channelLabel: string | null;
  agentName: string | null;
  contractDate: Date | null;
  currency: string;
  buyers: Array<{ name: string; percent: number | null }>;
  daires: Array<{ label: string; salePrice: number }>;
  /** Acenteli satışta dairelerin komisyon toplamı; değilse null. */
  commissionTotal: number | null;
  contractTotal: number;
  /** Yalnız manuel kur modunda (değer form state'inde) — TCMB önizlemesi burada yok. */
  manualEurTotal: number | null;
  installmentTotal: number;
  installmentCount: number;
  /** Her taksit planı kendi hedefine eşit mi (Daire Bazlı: her daire; Ortak: toplam). */
  installmentsMatch: boolean;
};

function Row({ k, children, strong }: { k: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className={cn("min-w-0 text-right tabular-nums", strong && "font-semibold")}>{children}</span>
    </div>
  );
}

const dash = <span className="text-muted-foreground">—</span>;

export function ContractSummaryPanel({ data, className }: { data: ContractSummaryData; className?: string }) {
  const ccy = data.currency;
  return (
    <aside className={cn("card-surface p-4", className)} aria-label="Sözleşme Özeti">
      <p className="text-sm font-semibold">Sözleşme Özeti</p>
      <p className="text-xs text-muted-foreground">Girdikçe güncellenir</p>
      <Separator className="my-3" />

      <Row k="Satış Kanalı">{data.channelLabel ?? dash}</Row>
      {data.agentName && <Row k="Acente">{data.agentName}</Row>}
      <Row k="Sözleşme Tarihi">
        {data.contractDate ? data.contractDate.toLocaleDateString("tr-TR") : dash}
      </Row>
      <Row k="Para Birimi">{ccy}</Row>
      <Row k="Alıcılar">
        {data.buyers.length === 0
          ? dash
          : data.buyers.map((b, i) => (
              <span key={i} className="block">
                {b.name}
                {b.percent != null && <span className="text-muted-foreground"> · %{b.percent}</span>}
              </span>
            ))}
      </Row>

      <Separator className="my-3" />
      {data.daires.map((d, i) => (
        <Row key={i} k={d.label}>
          <Money value={d.salePrice} currency={ccy} />
        </Row>
      ))}
      {data.commissionTotal != null && (
        <Row k="Komisyon">
          <Money value={data.commissionTotal} currency={ccy} />
        </Row>
      )}

      <Separator className="my-3" />
      <Row k="Sözleşme Tutarı" strong>
        <Money value={data.contractTotal} currency={ccy} />
      </Row>
      {data.manualEurTotal != null && (
        <Row k="EUR Karşılığı (manuel)">
          <Money value={data.manualEurTotal} />
        </Row>
      )}
      <Row k={`Taksit Toplamı (${data.installmentCount})`}>
        <Money value={data.installmentTotal} currency={ccy} />
      </Row>
      {data.installmentCount > 0 && (
        <div
          className={cn(
            "mt-2 flex items-start gap-2 rounded-md px-2.5 py-2 text-xs",
            data.installmentsMatch
              ? "bg-muted/60 text-muted-foreground"
              : "border border-warning-border bg-warning-bg text-warning-text"
          )}
        >
          {data.installmentsMatch ? (
            <Check className="mt-px size-3.5 shrink-0 text-primary" />
          ) : (
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
          )}
          {data.installmentsMatch
            ? "Taksit planları satış fiyatlarına eşit"
            : "Taksit toplamı satış fiyatına eşit değil"}
        </div>
      )}
    </aside>
  );
}
