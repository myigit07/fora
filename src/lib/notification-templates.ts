import { formatEUR } from "@/lib/format";
import { EUR, formatMoney } from "@/lib/money";

// WhatsApp message templates for outbound FORA notifications
// (src/lib/whatsapp-notify.ts). Money is shown in the CONTRACT currency with
// its EUR equivalent in parentheses ("120.000 USD (€ 105.483)"); EUR contracts
// keep the original "€ 250.000" text exactly. Dates use the Turkish short date
// format. These messages go to FINANS/YONETICI numbers
// only, so commission amounts are allowed here (never send these templates
// to SATIS — see CLAUDE.md role rules).

function formatDate(date: Date): string {
  return date.toLocaleDateString("tr-TR");
}

// Sözleşme birimi + (EUR). EUR sözleşmede yalnız EUR değeri (eski metin; manuel
// kurlu ödemede sözleşme tutarı EUR'dan kuruş farklı olabileceği için `eur`).
function amountText(value: number, currency: string, eur: number): string {
  if (currency === EUR) return formatEUR(eur);
  return `${formatMoney(value, currency)} (${formatEUR(eur)})`;
}

export function yeniSatis(data: {
  project: string;
  unit: string;
  type: string;
  floor: number;
  customer: string;
  /** Satış fiyatı — sözleşme para biriminde. */
  price: number;
  currency: string;
  priceEur: number;
  rep: string | null;
  date: Date;
}): string {
  return (
    "📋 *Yeni Satış*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit} (${data.type}, Kat ${data.floor})\n` +
    `Müşteri: ${data.customer}\n` +
    `Fiyat: ${amountText(data.price, data.currency, data.priceEur)}\n` +
    `Satış Temsilcisi: ${data.rep || "-"}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function tahsilatEklendi(data: {
  project: string;
  unit: string;
  customer: string;
  /** Borçtan düşen tutar — sözleşme para biriminde. */
  amount: number;
  currency: string;
  amountEur: number;
  method: string;
  date: Date;
}): string {
  return (
    "✅ *Tahsilat Alındı*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit}\n` +
    `Müşteri: ${data.customer}\n` +
    `Tutar: ${amountText(data.amount, data.currency, data.amountEur)}\n` +
    `Yöntem: ${data.method}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function satisIptalEdildi(data: {
  project: string;
  unit: string;
  customer: string;
  /** Toplam satış fiyatı — sözleşme para biriminde. */
  amount: number;
  currency: string;
  amountEur: number;
  date: Date;
}): string {
  return (
    "❌ *Satış İptal Edildi*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit}\n` +
    `Müşteri: ${data.customer}\n` +
    `Tutar: ${amountText(data.amount, data.currency, data.amountEur)}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function komisyonOdendi(data: {
  agent: string;
  /** Komisyondan düşen tutar — sözleşme para biriminde. */
  amount: number;
  currency: string;
  amountEur: number;
  unit: string;
  customer: string;
  date: Date;
}): string {
  return (
    "💼 *Komisyon Ödendi*\n" +
    `Acente: ${data.agent}\n` +
    `Tutar: ${amountText(data.amount, data.currency, data.amountEur)}\n` +
    `İlgili Satış: ${data.unit} - ${data.customer}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}
