import { Money, MoneyWithEur } from "@/components/ui/money";
import { EUR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import type { AggregatedPricing } from "@/lib/contract/pricing";

// Halkanın yarıçapı (r=55) — SVG dash geometrisi bundan türer.
const RING_RADIUS = 55;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// D2 fiyat özeti tasarımı — üç sütun: dikey şelale (fiyat oluşumu) · tam tahsilat
// halkası · yeşil tahsilat paneli. Şelale tutarlıdır (Liste (Brüt) − Brüt İndirim
// = Satış − Komisyon = Baz; Liste (Net) − Baz = Net İndirim; Ek İşler ayrı kalem).
// Tüm fiyat rakamları pricing.ts aggregatePricing'ten gelir — oranlar toplamlardan
// (ağırlıklı), satış başına oran ortalaması değil. Sözleşme Kartı'nda hem çok-daireli
// "Genel Toplam" (Σ) hem tek-daireli "Fiyat Özeti" (o tek satışın rakamları)
// için AYNI bileşen kullanılır — yalnızca başlık ve beslenen sayılar değişir.
export function PriceSummaryD2({
  title,
  pricing,
  extraWorks,
  collected,
  remaining,
  collectedPercent,
  currency = "EUR",
  remainingEur,
}: {
  title: string;
  /** Sözleşme para birimi — özet kart, parantez yok (tutarlar bu birimde). */
  currency?: string;
  pricing: AggregatedPricing;
  extraWorks: number;
  collected: number;
  remaining: number;
  collectedPercent: number;
  /** Euro bazında kalan bakiye (sözleşme kuruyla) — yalnız EUR dışı sözleşmede, soluk parantez. */
  remainingEur?: number;
}) {
  const pct = Math.max(0, Math.min(100, collectedPercent));
  const ringOffset = RING_CIRCUMFERENCE * (1 - pct / 100);

  return (
    <section className="card-surface p-4">
      <h2 className="mb-4 text-sm font-semibold text-foreground">{title}</h2>
      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_auto_1fr]">
        {/* Sol: dikey şelale akışı */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Liste Fiyatı (Brüt)</span>
            <Money currency={currency} value={pricing.listPriceGrossEur} />
          </div>
          <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
            <span>− Brüt İndirim ({formatPercent(pricing.grossDiscount.oran)})</span>
            <Money currency={currency} value={pricing.grossDiscount.tutar} className="text-warning-text" />
          </div>
          <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold">
            <span>Satış Fiyatı</span>
            <Money currency={currency} value={pricing.salePriceEur} className="text-primary" />
          </div>
          <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
            <span>− Komisyon ({formatPercent(pricing.commissionRate)})</span>
            <Money currency={currency} value={pricing.commissionAmountEur} className="text-warning-text" />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3 py-2 text-sm font-semibold">
            <span>Baz Fiyat</span>
            <Money currency={currency} value={pricing.basePriceEur} />
          </div>
          <div className="mt-1.5 flex items-center justify-between border-t px-3 pt-2 text-xs text-muted-foreground">
            <span>Liste Fiyatı (Net)</span>
            <Money currency={currency} value={pricing.listPriceNetEur} />
          </div>
          <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
            <span>Net İndirim ({formatPercent(pricing.netDiscount.oran)})</span>
            <Money currency={currency} value={pricing.netDiscount.tutar} className="font-medium text-foreground" />
          </div>
          <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
            <span>+ Ek İşler (ayrı)</span>
            <Money currency={currency} value={extraWorks} className="text-success-text" />
          </div>
        </div>

        {/* Merkez: tam tahsilat halkası */}
        <div className="flex flex-col items-center justify-center">
          <div className="relative h-32 w-32">
            <svg className="h-32 w-32 -rotate-90" viewBox="0 0 130 130">
              <circle
                cx="65"
                cy="65"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="12"
                stroke="currentColor"
                className="text-muted-foreground/20"
              />
              <circle
                cx="65"
                cy="65"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="12"
                strokeLinecap="round"
                stroke="currentColor"
                className="text-primary"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-foreground">%{collectedPercent}</span>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Tahsilat
              </span>
            </div>
          </div>
        </div>

        {/* Sağ: yeşil tahsilat paneli */}
        <div className="grid content-center gap-2.5 rounded-xl border border-success-border bg-success-bg p-4">
          <div className="rounded-lg bg-card p-3">
            <div className="text-xs text-muted-foreground">Toplam Tahsilat</div>
            <div className="mt-1 font-semibold text-success-text">
              <Money currency={currency} value={collected} />
            </div>
          </div>
          <div className="rounded-lg bg-card p-3">
            <div className="text-xs text-muted-foreground">Kalan Bakiye</div>
            <div className="mt-1 font-semibold">
              {currency !== EUR && remainingEur != null ? (
                <MoneyWithEur value={remaining} currency={currency} eur={remainingEur} stacked />
              ) : (
                <Money currency={currency} value={remaining} />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
