export const ROLE_LABELS: Record<string, string> = {
  YONETICI: "Yönetici",
  FINANS: "Finans",
  SATIS: "Satış",
};

export const APARTMENT_STATUS_LABELS: Record<string, string> = {
  MUSAIT: "Müsait",
  SATILDI: "Satıldı",
  REZERVE: "Rezerve",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  BANKA: "Banka",
  NAKIT: "Nakit",
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  FIRMA_DIREKT: "Firma Direkt Satış",
  FIRMA_TEMSILCISI_DIREKT: "Firma Temsilcisi Direkt Satış",
  ACENTE_ILE: "Acente İle Satış",
};

export const SALES_CHANNELS = [
  "FIRMA_DIREKT",
  "FIRMA_TEMSILCISI_DIREKT",
  "ACENTE_ILE",
] as const;

// Sözleşme ödeme/taksit modu (ContractPaymentEntryMode) etiketleri (v2).
export const CONTRACT_PAYMENT_MODE_LABELS: Record<string, string> = {
  DAIRE_BAZLI: "Daire Bazlı",
  ORTAK: "Ortak",
};

export const EXPENSE_PAYER_LABELS: Record<string, string> = {
  ALICI: "Alıcı",
  SATICI: "Satıcı",
};

// Russian labels for the ExpensePayer enum — used to fill the {masraf_kim_oder_ru}
// contract tag on the Russian side of a bilingual template. A static 2-value map
// (not a DB catalog) because ExpensePayer is a fixed enum, never company-configured.
export const EXPENSE_PAYER_RU_LABELS: Record<string, string> = {
  ALICI: "Покупатель",
  SATICI: "Продавец",
};

// English labels for the ExpensePayer enum — {masraf_kim_oder_en} on the English
// side of a Turkish-English (TR-EN) template.
export const EXPENSE_PAYER_EN_LABELS: Record<string, string> = {
  ALICI: "Buyer",
  SATICI: "Seller",
};

export const EXPENSE_PAYERS = ["ALICI", "SATICI"] as const;

// YALNIZ ödeme formu ve ödeme listeleri (tahsilat / komisyon ödemesi / ek iş
// tahsilatı): elle girilen değer bir KUR değil, sözleşme para birimindeki
// karşılık TUTARIdır. Sözleşme Kuru (sihirbaz) ve Log Kayıtları bu etiketleri
// değil EXCHANGE_RATE_TYPE_LABELS'ı kullanır.
export const PAYMENT_RATE_MODE_LABELS: Record<string, string> = {
  MERKEZ_BANKASI: "Merkez Bankası Kuru",
  MANUEL: "Manuel Karşılık",
};

export const EXCHANGE_RATE_TYPE_LABELS: Record<string, string> = {
  MERKEZ_BANKASI: "Merkez Bankası Kuru",
  MANUEL: "Manuel Kur",
};

// Ödeme para birimi seçenekleri artık firma CurrencyOption kataloğu ∩ TCMB
// (src/lib/payments.ts getPaymentCurrencyOptions); eski sabit liste kaldırıldı.

export const NOTIFICATION_EVENT_LABELS: Record<string, string> = {
  YENI_SATIS: "Yeni Satış",
  TAHSILAT_EKLENDI: "Tahsilat Alındı",
  SATIS_IPTAL_EDILDI: "Satış İptal Edildi",
  KOMISYON_ODENDI: "Komisyon Ödendi",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE: "Oluşturuldu",
  UPDATE: "Güncellendi",
  DELETE: "Silindi",
  LOGIN: "Giriş",
  LOGOUT: "Çıkış",
  EXPORT: "Dışa Aktarma",
  IMPORT: "İçe Aktarma",
  PDF_GENERATED: "PDF Oluşturuldu",
  COLLECTION_ADDED: "Tahsilat Eklendi",
  COMMISSION_PAID: "Komisyon Ödendi",
  SALE_CANCELLED: "Satış İptal Edildi",
  LOGO_UPLOADED: "Logo Yüklendi",
  USER_CREATED: "Kullanıcı Oluşturuldu",
  USER_DEACTIVATED: "Kullanıcı Pasifleştirildi",
  PASSWORD_CHANGED: "Şifre Değiştirildi",
  SESSIONS_REVOKED: "Oturumlar Sonlandırıldı",
  WHATSAPP_NUMBER_ADDED: "WhatsApp Numarası Eklendi",
  CONTRACT_GENERATED: "Sözleşme Oluşturuldu",
  SIGNED_CONTRACT_UPLOADED: "İmzalı Sözleşme Yüklendi",
  DOWNLOAD: "Dosya Açıldı",
  WHATSAPP_QUESTION: "WhatsApp Sorusu",
};

export const AUDIT_ENTITY_TYPE_LABELS: Record<string, string> = {
  SALE: "Satış",
  CUSTOMER: "Müşteri",
  APARTMENT: "Daire",
  PROJECT: "Proje",
  AGENT: "Acente",
  USER: "Kullanıcı",
  COLLECTION: "Tahsilat",
  INSTALLMENT: "Taksit",
  COMMISSION: "Komisyon",
  COMPANY: "Şirket",
  EXTRA_WORKS: "Ek İşler",
  EXPENSE_ITEM: "Masraf Kalemi",
  APARTMENT_TYPE: "Daire Tipi",
  FACADE: "Cephe",
  CURRENCY: "Para Birimi",
  CONTRACT_TEMPLATE: "Sözleşme Şablonu",
  GENERATED_CONTRACT: "Oluşturulan Sözleşme",
  CONTRACT: "Sözleşme",
  ADMIN: "Admin Paneli",
  REPORT: "Rapor",
  AUDIT_LOG: "Log Kaydı",
  WHATSAPP: "WhatsApp",
};
