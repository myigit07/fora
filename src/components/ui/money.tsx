import { cn } from "@/lib/utils";
import { formatEUR } from "@/lib/format";

/**
 * FORA Design System v2 — Para gösterimi (§2.1).
 *
 * Parasal (EUR) değerleri IBM Plex Mono ("para fontu") + tabular rakamlarla render
 * eder, böylece tutar sütunları hizalanır. `.font-money` utility'sini uygular.
 * Biçimlendirme tek kaynaktan (`formatEUR`) gelir — burada da `€ 460.000` üretir.
 *
 * SADECE tutarlar için kullanılır. Tarih, telefon, ID, IBAN, m², adet gibi diğer
 * sayısal alanlar gövde fontunda (Inter) kalmalıdır.
 *
 * Grafik ekseni/tooltip (recharts, SVG) ve PDF (@react-pdf) kendi font sistemlerini
 * kullandığından bu bileşen oralarda geçerli DEĞİLDİR — `formatEUR` doğrudan kullanılır.
 */
export function Money({
  value,
  className,
}: {
  value: number | string;
  className?: string;
}) {
  return <span className={cn("font-money", className)}>{formatEUR(value)}</span>;
}
