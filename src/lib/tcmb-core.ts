// TCMB kur bülteni — SAF yardımcılar (ağ/DB yok; birim testli: npm run test:tcmb).
// Ağ + önbellek katmanı src/lib/tcmb.ts'tedir.
//
// Takvim günü HER ZAMAN Europe/Istanbul'a göre belirlenir. DatePicker yerel
// (Türkiye) gece yarısını üretir — 28.09 00:00 (UTC+3) = 27.09 21:00 UTC. Sunucu
// UTC'de çalışırken Date#getDate() bir önceki günü verir ve yanlış bülten seçilir;
// istanbulDateKey bu kaymayı sunucu saat diliminden bağımsız olarak önler.

// Takvim günü kuralı TEK yerde: src/lib/date-range.ts (APP_TIME_ZONE).
import { istanbulDateKey } from "@/lib/date-range";
import { UserError } from "@/lib/user-error";

export { istanbulDateKey };

export const TCMB_BASE_URL = "https://www.tcmb.gov.tr/kurlar";

/**
 * TCMB'nin döviz alış kuru yayınladığı kodlar (Eylül 2026 bülteni) + TRY (baz).
 * XDR (IMF özel çekme hakkı) para birimi değildir → dışarıda. BGN 2026'da euroya
 * geçişle bültenden çıktı. Para birimi seçenekleri = firma CurrencyOption
 * kataloğu ∩ bu liste (Karar 9). Liste değişirse burası güncellenir.
 */
export const TCMB_CURRENCY_CODES: readonly string[] = [
  "TRY", "EUR", "USD", "GBP", "CHF", "JPY", "RUB", "AED", "AUD", "AZN", "CAD",
  "CNY", "DKK", "KRW", "KWD", "KZT", "NOK", "PKR", "QAR", "RON", "SAR", "SEK",
];

export function isTcmbSupportedCurrency(code: string): boolean {
  return TCMB_CURRENCY_CODES.includes(code);
}

/** Takvim anahtarına gün ekle/çıkar (saat diliminden bağımsız, UTC aritmetiği). */
export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** Takvim anahtarı → DB'deki @db.Date değeri (UTC gece yarısı). */
export function keyToDbDate(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/** DB @db.Date değeri → takvim anahtarı. */
export function dbDateToKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Bugünün bülteni today.xml'den, geçmiş günler arşivden (YYYYMM/DDMMYYYY.xml). */
export function tcmbUrl(key: string, todayKey: string, baseUrl = TCMB_BASE_URL): string {
  if (key === todayKey) return `${baseUrl}/today.xml`;
  const [y, m, d] = key.split("-");
  return `${baseUrl}/${y}${m}/${d}${m}${y}.xml`;
}

export interface TcmbRateRow {
  /** Döviz alış (ForexBuying), `unit` birim için TRY. */
  forexBuying: number;
  /** Kaç birim için yayınlandığı (çoğu 1; JPY 100). */
  unit: number;
}

export interface TcmbBulletin {
  /** Bültenin KENDİ tarihi (XML Tarih_Date/@Date) — "YYYY-MM-DD". */
  bulletinDate: string;
  rates: Record<string, TcmbRateRow>;
}

/**
 * Bülten XML'ini ayrıştırır. Tarih bültenin kendi Date özniteliğinden okunur
 * (today.xml saat 15:30'dan önce bir önceki iş gününün bültenini döndürür).
 * Geçersiz/eksik XML → null.
 */
export function parseTcmbBulletin(xml: string): TcmbBulletin | null {
  const dateMatch = xml.match(/<Tarih_Date\b[^>]*\bDate="(\d{2})\/(\d{2})\/(\d{4})"/);
  if (!dateMatch) return null;
  const bulletinDate = `${dateMatch[3]}-${dateMatch[1]}-${dateMatch[2]}`;
  const rates: Record<string, TcmbRateRow> = {};
  const blocks = xml.match(/<Currency\b[^>]*>[\s\S]*?<\/Currency>/g) ?? [];
  for (const block of blocks) {
    const kod = block.match(/Kod="([A-Z]+)"/)?.[1];
    const buying = block.match(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/)?.[1];
    const unitRaw = block.match(/<Unit>\s*(\d+)\s*<\/Unit>/)?.[1];
    if (!kod || !buying) continue;
    const forexBuying = parseFloat(buying);
    const unit = unitRaw ? parseInt(unitRaw, 10) : 1;
    if (Number.isFinite(forexBuying) && forexBuying > 0 && unit > 0) {
      rates[kod] = { forexBuying, unit };
    }
  }
  return rates.EUR ? { bulletinDate, rates } : null;
}

export class TcmbCurrencyNotFoundError extends UserError {
  constructor(code: string) {
    super(`Bu para birimi (${code}) için Merkez Bankası kuru bulunamadı. Lütfen manuel kur girin.`);
    this.name = "TcmbCurrencyNotFoundError";
  }
}

/**
 * 1 birim `code` kaç EUR eder (X→EUR, saklama yönü). ForexBuying çapraz kuru:
 * (X_TRY / X_unit) ÷ (EUR_TRY / EUR_unit). TRY → 1 / EURTRY; EUR → 1.
 */
export function eurRateFromBulletin(bulletin: TcmbBulletin, code: string): number {
  if (code === "EUR") return 1;
  const eur = bulletin.rates.EUR;
  const eurTry = eur.forexBuying / eur.unit;
  if (code === "TRY") return 1 / eurTry;
  const row = bulletin.rates[code];
  if (!row) throw new TcmbCurrencyNotFoundError(code);
  return row.forexBuying / row.unit / eurTry;
}
