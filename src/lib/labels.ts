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

export const EXCHANGE_RATE_TYPE_LABELS: Record<string, string> = {
  MERKEZ_BANKASI: "Merkez Bankası Kuru",
  MANUEL: "Manuel Kur",
};

export const CURRENCY_OPTIONS = ["EUR", "TRY", "USD", "GBP", "RUB"] as const;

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
  WHATSAPP_NUMBER_ADDED: "WhatsApp Numarası Eklendi",
};

export const AUDIT_ENTITY_TYPE_LABELS: Record<string, string> = {
  SALE: "Satış",
  CUSTOMER: "Müşteri",
  APARTMENT: "Daire",
  PROJECT: "Proje",
  AGENT: "Emlakçı",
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
};
