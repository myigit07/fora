import { EUR, formatMoney } from "@/lib/money";

// EUR tutar — tek kaynak formatMoney (çıktı birebir aynı: "€ 250.000").
export function formatEUR(amount: number | string) {
  return formatMoney(amount, EUR);
}

// Tahsilatın orijinal para birimindeki tutarı: EUR için uygulamanın standart
// biçimi ("€ 250.000"), diğer para birimleri kodlarıyla ("10.000 USD").
// Görüntüde para fontuyla (.font-money) kullanılır.
export function formatOriginalAmount(amount: number | string, currency: string) {
  if (currency === "EUR") return formatEUR(amount);
  const n = typeof amount === "string" ? Number(amount) : amount;
  return `${n.toLocaleString("tr-TR")} ${currency}`;
}

// The DB stores `exchangeRate` in the foreign→EUR direction (e.g. 0,0284 for
// TRY) — see the collection actions. Turkish users read FX in the market
// convention "1 EUR = X foreign" (e.g. 35,20 TRY), which is the RECIPROCAL.
// This is a DISPLAY-ONLY conversion — the stored value never changes. Returns
// the formatted reciprocal number only (callers add the "1 EUR = … {currency}"
// wording) so every display site stays consistent.
export function formatMarketRate(exchangeRate: number | null | undefined): string {
  const n = typeof exchangeRate === "number" ? exchangeRate : Number(exchangeRate);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return (1 / n).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/**
 * Ödeme satırındaki küçük kur notu (tahsilat / komisyon ödemesi / ek iş; ekran ve
 * Müşteri Fişi aynı metni kullanır):
 *   • Manuel Karşılık (ödeme birimi ≠ sözleşme birimi) → "Manuel karşılık (≈ 1 EUR = 55 TRY)".
 *     Örtük kur iki TUTARDAN hesaplanır (saklanan kurdan değil) ve 4 ondalığa
 *     yuvarlanır → 55.000 / 1.000 her zaman "55" (54,9999 olmaz). Taban: taraflardan
 *     biri EUR ise EUR, değilse sözleşme birimi.
 *   • Merkez Bankası (ödeme ≠ EUR) → "Kur: 1 EUR = 55,0826 TRY" (kullanılan kur).
 *   • Aksi hâlde null.
 */
export function paymentRateNote(
  p: {
    originalAmount: number;
    originalCurrency: string;
    contractAmount: number;
    exchangeRate: number | null;
    exchangeRateType: string;
  },
  contractCurrency: string
): string | null {
  if (p.exchangeRateType === "MANUEL" && p.originalCurrency !== contractCurrency) {
    const implied = impliedRateText(p.originalAmount, p.originalCurrency, p.contractAmount, contractCurrency);
    return implied ? `Manuel karşılık (≈ ${implied})` : "Manuel karşılık";
  }
  if (p.originalCurrency === "EUR" || p.exchangeRate == null) return null;
  return `Kur: 1 EUR = ${formatMarketRate(p.exchangeRate)} ${p.originalCurrency}`;
}

function impliedRateText(
  originalAmount: number,
  originalCurrency: string,
  contractAmount: number,
  contractCurrency: string
): string | null {
  if (!(originalAmount > 0) || !(contractAmount > 0)) return null;
  // "1 {taban} = X {karşı}": ödeme EUR ise taban EUR / karşı sözleşme birimi;
  // değilse taban sözleşme birimi (EUR sözleşmede EUR) / karşı ödeme birimi.
  const [base, quote, x] =
    originalCurrency === "EUR"
      ? ["EUR", contractCurrency, contractAmount / originalAmount]
      : [contractCurrency, originalCurrency, originalAmount / contractAmount];
  const rounded = Math.round(x * 10_000) / 10_000;
  const text = rounded.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
  return `1 ${base} = ${text} ${quote}`;
}

// Oran (0,105) → "%10,5" (Türkçe yüzde gösterimi). Negatif oran "-%10,5" olur —
// indirim oranları satış liste fiyatını aştığında normal olarak negatiftir.
export function formatPercent(ratio: number, maxFractionDigits = 1): string {
  if (!Number.isFinite(ratio)) return "—";
  const pct = Math.abs(ratio * 100).toLocaleString("tr-TR", {
    maximumFractionDigits: maxFractionDigits,
  });
  return `${ratio < 0 && pct !== "0" ? "-" : ""}%${pct}`;
}
