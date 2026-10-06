import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_TYPE_LABELS,
  ROLE_LABELS,
  APARTMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  EXCHANGE_RATE_TYPE_LABELS,
  NOTIFICATION_EVENT_LABELS,
} from "@/lib/labels";
import { formatEUR, formatMarketRate } from "@/lib/format";
import { EUR, formatMoney, formatRate } from "@/lib/money";
import { CONTRACT_LANGUAGE_LABELS } from "@/lib/contract/language";

// Türkçe alan adları — audit log old/new değerlerindeki (Prisma satırı +
// metadata) anahtarlar için. Bilinmeyen anahtarlar ham haliyle gösterilir.
export const AUDIT_FIELD_LABELS: Record<string, string> = {
  // Satış
  projectId: "Proje",
  apartmentId: "Daire",
  customerId: "Müşteri",
  agentId: "Acente",
  // Eski (Madde 3 öncesi) satış kayıtlarının alanları — temsilciler artık Sözleşme
  // seviyesinde (İlk/Güncel); bu etiketler yalnız geçmiş log kayıtları içindir.
  salesRepId: "Satış Sorumlusu",
  salesManagerId: "Satış Temsilcisi",
  contractDate: "Sözleşme Tarihi",
  listPriceGrossEur: "Liste Fiyatı (Brüt)",
  listPriceGrossManual: "Liste Fiyatı (Brüt) Girişi",
  listPriceNetEur: "Liste Fiyatı (Net)",
  listPriceNetManual: "Liste Fiyatı (Net) Girişi",
  salePriceEur: "Satış Fiyatı",
  commissionAmountEur: "Komisyon Tutarı",
  extraWorksAmountEur: "Ek İşler Tutarı",
  // Para-birimi-nötr adlar (çoklu para birimi, 2026-09-28 yeniden adlandırması).
  // Eski "...Eur" anahtarları yukarıda KALIR: eski log kayıtları onları taşır.
  listPriceGross: "Liste Fiyatı (Brüt)",
  listPriceNet: "Liste Fiyatı (Net)",
  salePrice: "Satış Fiyatı",
  commissionAmount: "Komisyon Tutarı",
  extraWorksAmount: "Ek İşler Tutarı",
  deliveryDelayPenalty: "Gecikme Cezası",
  deliveryDelayPenaltyEur: "Gecikme Cezası",
  negotiatedCommissionTotal: "Toplam Komisyon (Pazarlıklı)",
  negotiatedCommissionTotalEur: "Toplam Komisyon (Pazarlıklı)",
  // Para birimi değişikliği (changeContractCurrency): düz metin özetler.
  installmentsSummary: "Taksitler",
  expenseItemsSummary: "Masraf Kalemleri",
  listPrice: "Liste Fiyatı (Brüt)",
  listPriceEur: "Liste Fiyatı (Brüt)",
  status: "Durum",
  notes: "Not",
  // Daire
  unitNo: "Daire No",
  floor: "Kat",
  type: "Tip",
  orientation: "Cephe",
  areaM2: "M²",
  // Müşteri / Acente / Kullanıcı / Firma
  name: "Ad",
  // Katalogların çeviri adları (Daire / Site / Dükkan Özellikleri)
  nameRu: "Rusça Adı",
  nameEn: "İngilizce Adı",
  nationality: "Uyruk",
  phone: "Telefon",
  email: "E-posta",
  firmName: "Firma Adı",
  description: "Açıklama",
  role: "Rol",
  isActive: "Aktiflik",
  logoUrl: "Logo",
  // Tahsilat / Komisyon / Taksit
  collectionDate: "Tahsilat Tarihi",
  paymentDate: "Ödeme Tarihi",
  dueDate: "Vade Tarihi",
  installmentNo: "Taksit No",
  amountEur: "EUR Karşılığı",
  amount: "Tutar",
  contractAmount: "Tutar",
  originalAmount: "Orijinal Tutar",
  originalCurrency: "Para Birimi",
  exchangeRateType: "Kur Türü",
  exchangeRate: "Kur",
  // Sözleşme para birimi / kuru (çoklu para birimi)
  currency: "Para Birimi",
  listPriceCurrency: "Liste Fiyatı Para Birimi",
  eurRate: "Sözleşme Kuru",
  rateSource: "Kur Tipi",
  rateDate: "Kur Tarihi",
  manualEurTotal: "Manuel EUR Toplamı",
  // Para birimi değiştirme — silinen kayıt özeti (metadata)
  deletedCollections: "Silinen Tahsilatlar",
  deletedCollectionsItems: "Silinen Tahsilat Kayıtları",
  deletedExtraWorksCollections: "Silinen Ek İş Tahsilatları",
  deletedExtraWorksCollectionsItems: "Silinen Ek İş Tahsilatı Kayıtları",
  deletedCommissionPayments: "Silinen Komisyon Ödemeleri",
  deletedCommissionPaymentsItems: "Silinen Komisyon Ödemesi Kayıtları",
  paymentMethod: "Ödeme Yöntemi",
  // WhatsApp / bildirim
  phoneNumber: "Telefon Numarası",
  notificationEventType: "Bildirim Türü",
  enabled: "Durum",
  // Metadata anahtarları
  source: "Kaynak",
  success: "Sonuç",
  reason: "Neden",
  count: "Adet",
  unitNos: "Daire No'ları",
  bulk: "Toplu İşlem",
  fileName: "Dosya Adı",
  fileSizeBytes: "Dosya Boyutu",
  mimeType: "Dosya Türü",
  totalRows: "Toplam Satır",
  createdCount: "Oluşturulan Kayıt",
  // Sözleşme üretimi / şablon yükleme: seçilen sözleşme dili
  language: "Sözleşme Dili",
};

// İç/teknik alanlar — kullanıcıya gösterilmez.
const HIDDEN_FIELDS = new Set(["id", "companyId", "saleId", "createdById", "createdAt"]);

const DATE_FIELDS = new Set([
  "contractDate",
  "collectionDate",
  "paymentDate",
  "dueDate",
  "rateDate",
]);

// Para alanları. Eski kayıtlar "...Eur" anahtarlarını taşır (endsWith("Eur")
// yakalar); yeniden adlandırılmış para-birimi-nötr anahtarlar burada listelenir.
const MONEY_FIELDS = new Set([
  "listPriceGross",
  "listPriceNet",
  "salePrice",
  "commissionAmount",
  "extraWorksAmount",
  "deliveryDelayPenalty",
  "negotiatedCommissionTotal",
  "listPrice",
  "amount",
  "contractAmount",
]);

// Enum değerlerinin Türkçe karşılıkları, alan bazında.
const FIELD_VALUE_LABELS: Record<string, Record<string, string>> = {
  status: {
    AKTIF: "Aktif",
    IPTAL: "İptal",
    ...APARTMENT_STATUS_LABELS,
  },
  role: ROLE_LABELS,
  paymentMethod: PAYMENT_METHOD_LABELS,
  exchangeRateType: EXCHANGE_RATE_TYPE_LABELS,
  rateSource: EXCHANGE_RATE_TYPE_LABELS,
  language: CONTRACT_LANGUAGE_LABELS,
  notificationEventType: NOTIFICATION_EVENT_LABELS,
  reason: {
    user_not_found: "Kullanıcı bulunamadı",
    invalid_password: "Hatalı şifre",
    inactive: "Pasif kullanıcı",
    rate_limited: "Çok fazla deneme",
  },
  source: {
    admin_panel: "Admin Paneli",
  },
};

// true/false'un alan bazında Türkçe karşılığı ([true, false] sırasıyla).
const BOOLEAN_LABELS: Record<string, [string, string]> = {
  isActive: ["Aktif", "Pasif"],
  enabled: ["Açık", "Kapalı"],
  success: ["Başarılı", "Başarısız"],
  listPriceGrossManual: ["Manuel", "Daire Kartından"],
  listPriceNetManual: ["Manuel", "Otomatik (Brüt × %85)"],
};

const MAX_VALUE_LENGTH = 60;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function truncate(value: string): string {
  return value.length > MAX_VALUE_LENGTH
    ? `${value.slice(0, MAX_VALUE_LENGTH - 1)}…`
    : value;
}

/**
 * Kaydın para birimi: MONEY_FIELDS değerleri bu birimde yazılır. Kaynak sırası:
 * kaydın kendi `currency` alanı (ör. Sözleşme), log anına eklenen gizli
 * `_currency` (Satış/Tahsilat/Komisyon — sözleşme birimi; toAuditJsonWithCurrency).
 * Daire "Liste Fiyatı" kendi `listPriceCurrency`'sini kullanır. Bilinmiyorsa
 * (eski kayıtlar — hepsi EUR'du) undefined → eskisi gibi EUR.
 */
function recordCurrency(rec: Record<string, unknown> | null, field: string): string | undefined {
  if (!rec) return undefined;
  const v = field === "listPrice" ? rec.listPriceCurrency : (rec.currency ?? rec._currency);
  return typeof v === "string" && v ? v : undefined;
}

export function formatAuditValue(field: string, value: unknown, currency?: string): string {
  if (value === null || value === undefined || value === "") return "—";

  if (typeof value === "boolean") {
    const labels = BOOLEAN_LABELS[field] ?? ["Evet", "Hayır"];
    return value ? labels[0] : labels[1];
  }

  if (typeof value === "number") {
    // Sözleşme biriminde saklanan para alanları; EUR (ya da bilinmeyen) → eskisi gibi.
    if (MONEY_FIELDS.has(field) && currency && currency !== EUR) {
      return formatMoney(value, currency);
    }
    if (field.endsWith("Eur") || MONEY_FIELDS.has(field) || field === "manualEurTotal") {
      return formatEUR(value);
    }
    if (field === "eurRate") {
      // Sözleşme kuru X→EUR saklanır; "1 EUR = 1,1376 USD" olarak gösterilir.
      // EUR sözleşmede kur yoktur (ör. para birimi EUR'a değiştirildiğinde).
      if (currency === EUR) return "—";
      return (currency && formatRate(value, currency)) || `1 EUR = ${formatMarketRate(value)}`;
    }
    if (field === "exchangeRate") {
      // Stored foreign→EUR; shown in market convention (1 EUR = X foreign).
      // The currency code appears on its own "Para Birimi" line in the same entry.
      return `1 EUR = ${formatMarketRate(value)}`;
    }
    if (field === "areaM2") return `${value.toLocaleString("tr-TR")} m²`;
    if (field === "fileSizeBytes") {
      return `${Math.max(1, Math.round(value / 1024)).toLocaleString("tr-TR")} KB`;
    }
    return value.toLocaleString("tr-TR");
  }

  if (typeof value === "string") {
    const enumLabel = FIELD_VALUE_LABELS[field]?.[value];
    if (enumLabel) return enumLabel;
    if (DATE_FIELDS.has(field) || ISO_DATE_RE.test(value)) {
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("tr-TR");
    }
    return truncate(value);
  }

  if (Array.isArray(value)) {
    return truncate(value.map((v) => formatAuditValue(field, v, currency)).join(", "));
  }

  // Nadir iç içe nesneler (ör. include edilmiş ilişki) — ham JSON yerine
  // "anahtar: değer" çiftleri olarak düzleştirilir.
  if (typeof value === "object") {
    return truncate(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !k.startsWith("_") && !HIDDEN_FIELDS.has(k))
        .map(([k, v]) => `${AUDIT_FIELD_LABELS[k] ?? k}: ${formatAuditValue(k, v)}`)
        .join(", ")
    );
  }

  return truncate(String(value));
}

export type AuditChange = {
  field: string;
  label: string;
  // null = o taraf hiç yok (ör. CREATE'te eski değer, DELETE'te yeni değer).
  oldValue: string | null;
  newValue: string | null;
};

function toRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * old/new JSON'ını Türkçe etiketli, biçimlenmiş değer çiftlerine çevirir.
 * İki taraf da doluysa yalnızca değişen alanlar döner; tek taraf doluysa
 * (CREATE/DELETE/metadata) o tarafın tüm görünür alanları döner.
 */
export function computeAuditChanges(
  oldValues: unknown,
  newValues: unknown
): AuditChange[] {
  const oldRec = toRecord(oldValues);
  const newRec = toRecord(newValues);
  if (!oldRec && !newRec) return [];

  const keys = Array.from(
    new Set([...Object.keys(oldRec ?? {}), ...Object.keys(newRec ?? {})])
  );

  const changes: AuditChange[] = [];
  for (const key of keys) {
    if (HIDDEN_FIELDS.has(key) || key.startsWith("_")) continue;
    const oldV = oldRec?.[key];
    const newV = newRec?.[key];
    if (oldRec && newRec && JSON.stringify(oldV) === JSON.stringify(newV)) continue;
    changes.push({
      field: key,
      label: AUDIT_FIELD_LABELS[key] ?? key,
      oldValue:
        oldRec && key in oldRec
          ? formatAuditValue(key, oldV, recordCurrency(oldRec, key) ?? recordCurrency(newRec, key))
          : null,
      newValue:
        newRec && key in newRec
          ? formatAuditValue(key, newV, recordCurrency(newRec, key) ?? recordCurrency(oldRec, key))
          : null,
    });
  }
  return changes;
}

/**
 * "İşlem Detayı" sütunu için tek satırlık, insan-okur açıklama üretir.
 */
export function describeAuditRow(row: {
  action: string;
  entityType: string;
  oldValues: unknown;
  newValues: unknown;
}): string {
  const entityLabel = AUDIT_ENTITY_TYPE_LABELS[row.entityType] ?? row.entityType;

  switch (row.action) {
    case "CREATE":
      return `${entityLabel} oluşturuldu`;
    case "DELETE":
      return `${entityLabel} silindi`;
    case "UPDATE": {
      const changes = computeAuditChanges(row.oldValues, row.newValues);
      if (changes.length === 0) return `${entityLabel} güncellendi`;
      const first = changes[0];
      const description = `${first.label} değiştirildi: ${first.oldValue ?? "—"} → ${first.newValue ?? "—"}`;
      return changes.length > 1
        ? `${description} (+${changes.length - 1} alan)`
        : description;
    }
    default:
      return AUDIT_ACTION_LABELS[row.action] ?? row.action;
  }
}
