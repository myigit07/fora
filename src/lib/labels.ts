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
