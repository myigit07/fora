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
}: {
  value: number | string;
  currency: string;
  secondaryValue: number | string | null | undefined;
  secondaryCurrency: string;
  className?: string;
}) {
  return (
    <span className={cn("font-money whitespace-nowrap", className)}>
      {formatMoney(value, currency)}
      {secondaryValue != null && secondaryCurrency !== currency && (
        <span className="ml-1 text-[0.85em] font-normal text-muted-foreground">
          ({formatMoney(secondaryValue, secondaryCurrency)})
        </span>
      )}
    </span>
  );
}

/** Kartlar / fişler / sözleşme listesi: sözleşme biriminde tutar + soluk EUR. */
export function MoneyWithEur({
  value,
  currency,
  eur,
  className,
}: {
  value: number | string;
  currency: string;
  eur: number | string | null | undefined;
  className?: string;
}) {
  return (
    <MoneyPair
      value={value}
      currency={currency}
      secondaryValue={eur}
      secondaryCurrency={EUR}
      className={className}
    />
  );
}

/** Raporlar / Genel Bakış satırları: EUR + (EUR dışıysa) soluk sözleşme tutarı. */
export function EurWithContract({
  eur,
  value,
  currency,
  className,
}: {
  eur: number | string;
  value: number | string | null | undefined;
  currency: string;
  className?: string;
}) {
  return (
    <MoneyPair
      value={eur}
      currency={EUR}
      secondaryValue={value}
      secondaryCurrency={currency}
      className={className}
    />
  );
}
