import { formatEUR } from "@/lib/format";

// WhatsApp message templates for outbound FORA notifications
// (src/lib/whatsapp-notify.ts). All money is EUR-denominated and formatted
// with formatEUR (which already includes the "€ " prefix); dates use the
// Turkish short date format. These messages go to FINANS/YONETICI numbers
// only, so commission amounts are allowed here (never send these templates
// to SATIS — see CLAUDE.md role rules).

function formatDate(date: Date): string {
  return date.toLocaleDateString("tr-TR");
}

export function yeniSatis(data: {
  project: string;
  unit: string;
  type: string;
  floor: number;
  customer: string;
  priceEur: number;
  rep: string | null;
  date: Date;
}): string {
  return (
    "🏢 *FORA Bildirimi*\n" +
    "📋 *Yeni Satış*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit} (${data.type}, Kat ${data.floor})\n` +
    `Müşteri: ${data.customer}\n` +
    `Fiyat: ${formatEUR(data.priceEur)}\n` +
    `Temsilci: ${data.rep ?? "-"}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function tahsilatEklendi(data: {
  project: string;
  unit: string;
  customer: string;
  amountEur: number;
  method: string;
  date: Date;
}): string {
  return (
    "💰 *FORA Bildirimi*\n" +
    "✅ *Tahsilat Alındı*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit}\n` +
    `Müşteri: ${data.customer}\n` +
    `Tutar: ${formatEUR(data.amountEur)}\n` +
    `Yöntem: ${data.method}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function satisIptalEdildi(data: {
  project: string;
  unit: string;
  customer: string;
  date: Date;
}): string {
  return (
    "🏢 *FORA Bildirimi*\n" +
    "❌ *Satış İptal Edildi*\n" +
    `Proje: ${data.project}\n` +
    `Daire: ${data.unit}\n` +
    `Müşteri: ${data.customer}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}

export function komisyonOdendi(data: {
  agent: string;
  amountEur: number;
  unit: string;
  customer: string;
  date: Date;
}): string {
  return (
    "🤝 *FORA Bildirimi*\n" +
    "💼 *Komisyon Ödendi*\n" +
    `Emlakçı: ${data.agent}\n` +
    `Tutar: ${formatEUR(data.amountEur)}\n` +
    `İlgili Satış: ${data.unit} - ${data.customer}\n` +
    `Tarih: ${formatDate(data.date)}`
  );
}
