export function formatEUR(amount: number | string) {
  const n = typeof amount === "string" ? Number(amount) : amount;
  const formatted = new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(n));
  return `€ ${formatted}`;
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
