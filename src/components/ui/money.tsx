import { cn } from "@/lib/utils";
import { EUR, formatMoney } from "@/lib/money";

/**
 * FORA Design System v2 — Para gösterimi (§2.1).
 *
 * Parasal değerleri IBM Plex Mono ("para fontu") + tabular rakamlarla render
 * eder, böylece tutar sütunları hizalanır. `.font-money` utility'sini uygular.
 * Biçimlendirme tek kaynaktan (`formatMoney`) gelir — EUR için `€ 460.000`
 * (eski formatEUR ile birebir), diğerleri `125.000 USD`.
 *
 * SADECE tutarlar için kullanılır. Tarih, telefon, ID, IBAN, m², adet gibi diğer
 * sayısal alanlar gövde fontunda (Inter) kalmalıdır.
 *
 * Grafik ekseni/tooltip (recharts, SVG) ve PDF (@react-pdf) kendi font sistemlerini
 * kullandığından bu bileşen oralarda geçerli DEĞİLDİR — `formatMoney` doğrudan kullanılır.
 */
export function Money({
  value,
  currency = EUR,
  className,
}: {
  value: number | string;
  currency?: string;
  className?: string;
}) {
  return <span className={cn("font-money", className)}>{formatMoney(value, currency)}</span>;
}

/**
 * Birincil tutar + soluk, küçük parantezli ikincil tutar. Tek satırda kalır
 * (nowrap) ve tabular rakam kullanır; parantezli satırlar kaymaz. İkincil tutar
 * yoksa (ya da aynı para birimindeyse) yalnız birincil gösterilir.
 * Parantez yalnız satır bazlı tablolarda kullanılır — toplam/özet kartlarında değil
 * (CLAUDE.md "Çoklu para birimi kuralları › Display").
 */
function MoneyPair({
  value,
  currency,
  secondaryValue,
  secondaryCurrency,
  className,
  stacked,
}: {
  value: number | string;
  currency: string;
  secondaryValue: number | string | null | undefined;
  secondaryCurrency: string;
  className?: string;
  /** Dar/çok sütunlu tablolar: parantez tutarın altında (sütun genişlemez). */
  stacked?: boolean;
}) {
  return (
    <span className={cn("font-money whitespace-nowrap", className)}>
      {formatMoney(value, currency)}
      {secondaryValue != null && secondaryCurrency !== currency && (
        <span
          className={cn(
            "text-[0.85em] font-normal text-muted-foreground",
            stacked ? "block" : "ml-1"
          )}
        >
          ({formatMoney(secondaryValue, secondaryCurrency)})
        </span>
      )}
    </span>
  );
}

/**
 * Kur farkı (tahsilat / komisyon ödemesi satırları): tutarın ALTINDA, küçük ve
 * etiketli — "Kur farkı +€ 1,20"; + kazanç yeşil, − zarar kırmızı. |fark| < 0,005 →
 * hiçbir şey gösterilmez (EUR ödemeler, EUR sözleşmede Manuel Karşılık kayıtları).
 */
export function FxDiffMark({ value, className }: { value: number; className?: string }) {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return null;
  const positive = value > 0;
  return (
    <span
      className={cn("block whitespace-nowrap text-[0.8em] tabular-nums", className)}
      title={positive ? "Kur farkı (kazanç)" : "Kur farkı (zarar)"}
    >
      <span className="text-muted-foreground">Kur farkı </span>
      <span className={cn("font-money", positive ? "text-success-text" : "text-danger-text")}>
        {positive ? "+" : "−"}
        {formatMoney(Math.abs(value), EUR, 2)}
      </span>
    </span>
  );
}

/** Kartlar / fişler / sözleşme listesi: sözleşme biriminde tutar + soluk EUR. */
export function MoneyWithEur({
  value,
  currency,
  eur,
  className,
  stacked,
}: {
  value: number | string;
  currency: string;
  eur: number | string | null | undefined;
  className?: string;
  stacked?: boolean;
}) {
  return (
    <MoneyPair
      value={value}
      currency={currency}
      secondaryValue={eur}
      secondaryCurrency={EUR}
      className={className}
      stacked={stacked}
    />
  );
}

/** Raporlar / Genel Bakış satırları: EUR + (EUR dışıysa) soluk sözleşme tutarı. */
export function EurWithContract({
  eur,
  value,
  currency,
  className,
  stacked,
}: {
  eur: number | string;
  value: number | string | null | undefined;
  currency: string;
  className?: string;
  stacked?: boolean;
}) {
  return (
    <MoneyPair
      value={eur}
      currency={EUR}
      secondaryValue={value}
      secondaryCurrency={currency}
      className={className}
      stacked={stacked}
    />
  );
}
