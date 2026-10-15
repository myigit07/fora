import { istanbulDateKey } from "@/lib/date-range";

// Acente Kartı + Acente Fişi "Komisyon Ödemeleri" tablosu — satır tipi, filtre ve
// filtre notu TEK kaynaktan (saf; istemci + sunucu). Ekrandaki tablo ve PDF aynı
// fonksiyonla süzülür, böylece PDF ekranda görüleni basar.
//
// Kapsam (yükleyici: `loadAgentCommissionPayments`): acenteye yapılan TÜM
// komisyon ödemeleri — iptal edilmiş sözleşmelerinkiler dahil ("İptal edilmiş
// sözleşme" etiketiyle; para gerçekten ödenmiştir). Toplam satırı YOK: üstteki
// "Satışlar ve Komisyonlar" toplamları (yalnız aktif, Acente İle Satış) ile
// çelişmesin. Filtreler yalnız bu tabloyu etkiler.

export type CommissionPaymentListRow = {
  id: string;
  saleId: string;
  contractId: string | null;
  contractNumber: string | null;
  paymentDate: Date;
  projectId: string;
  projectName: string;
  apartmentId: string;
  unitNo: string;
  customerName: string;
  /** Gerçekte ödenen tutar ve para birimi. */
  originalAmount: number;
  originalCurrency: string;
  /** Ödeme günü kuruyla gerçek EUR. */
  amountEur: number;
  /** Komisyondan düşen tutar (sözleşme para birimi). */
  contractAmount: number;
  contractCurrency: string;
  exchangeRateType: "MERKEZ_BANKASI" | "MANUEL";
  exchangeRate: number | null;
  paymentMethod: "BANKA" | "NAKIT";
  notes: string | null;
  /** Sözleşme iptal edilmiş → düzenleme/silme kapalı, "İptal" etiketi. */
  cancelled: boolean;
};

export type CommissionPaymentFilters = {
  /** Europe/Istanbul takvim günü "YYYY-MM-DD" (dahil). */
  from?: string;
  to?: string;
  projectId?: string;
  apartmentId?: string;
  /** Müşteri adı içinde arama (büyük/küçük harf duyarsız). */
  customer?: string;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function trLower(s: string): string {
  return s.toLocaleLowerCase("tr-TR");
}

export function filterCommissionPayments<T extends CommissionPaymentListRow>(
  rows: readonly T[],
  f: CommissionPaymentFilters
): T[] {
  const q = trLower((f.customer ?? "").trim());
  return rows.filter((r) => {
    const day = istanbulDateKey(r.paymentDate);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.projectId && r.projectId !== f.projectId) return false;
    if (f.apartmentId && r.apartmentId !== f.apartmentId) return false;
    if (q && !trLower(r.customerName).includes(q)) return false;
    return true;
  });
}

/** Boş/geçersiz değerleri atar (URL'den gelen PDF parametreleri için). */
export function parseCommissionPaymentFilters(
  get: (key: string) => string | null
): CommissionPaymentFilters {
  const str = (k: string) => {
    const v = get(k)?.trim();
    return v ? v.slice(0, 200) : undefined;
  };
  const day = (k: string) => {
    const v = str(k);
    return v && DATE_KEY.test(v) ? v : undefined;
  };
  return {
    from: day("from"),
    to: day("to"),
    projectId: str("projectId"),
    apartmentId: str("apartmentId"),
    customer: str("customer"),
  };
}

/** PDF indirme bağlantısının sorgu metni ("" = filtre yok). */
export function commissionPaymentFiltersToQuery(f: CommissionPaymentFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

function fmtDayKey(key: string): string {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y}`;
}

/**
 * PDF altındaki küçük filtre notu; filtre yoksa null (not basılmaz). Proje/daire
 * adları satırlardan çözülür (bilinmeyen id → not yine de "seçili" der).
 */
export function describeCommissionPaymentFilters(
  f: CommissionPaymentFilters,
  rows: readonly CommissionPaymentListRow[]
): string | null {
  const parts: string[] = [];
  if (f.from || f.to) {
    parts.push(
      `Tarih: ${f.from ? fmtDayKey(f.from) : "…"} – ${f.to ? fmtDayKey(f.to) : "…"}`
    );
  }
  if (f.projectId) {
    const name = rows.find((r) => r.projectId === f.projectId)?.projectName;
    parts.push(`Proje: ${name ?? "seçili proje"}`);
  }
  if (f.apartmentId) {
    const unit = rows.find((r) => r.apartmentId === f.apartmentId)?.unitNo;
    parts.push(`Daire: ${unit ?? "seçili daire"}`);
  }
  if (f.customer?.trim()) parts.push(`Müşteri: "${f.customer.trim()}"`);
  return parts.length ? `Filtre — ${parts.join(" · ")}` : null;
}
