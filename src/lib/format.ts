export function formatEUR(amount: number | string) {
  const n = typeof amount === "string" ? Number(amount) : amount;
  const formatted = new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(n));
  return `€ ${formatted}`;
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

// Oran (0,105) → "%10,5" (Türkçe yüzde gösterimi). Negatif oran "-%10,5" olur —
// indirim oranları satış liste fiyatını aştığında normal olarak negatiftir.
export function formatPercent(ratio: number, maxFractionDigits = 1): string {
  if (!Number.isFinite(ratio)) return "—";
  const pct = Math.abs(ratio * 100).toLocaleString("tr-TR", {
    maximumFractionDigits: maxFractionDigits,
  });
  return `${ratio < 0 && pct !== "0" ? "-" : ""}%${pct}`;
}
