export const SATISLAR_SHEET = "Satışlar";
export const TAKSITLER_SHEET = "Taksitler";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 1000;
// Taksitler sheet: up to 200 installments for each of MAX_IMPORT_ROWS sales would be
// 200k rows; real imports are far smaller, so cap at a level a FINANS file never hits.
export const MAX_IMPORT_INSTALLMENT_ROWS = 20_000;

export const SALE_COLUMNS = {
  siraNo: "Sıra No",
  projectName: "Proje Adı",
  unitNo: "Daire No",
  customerName: "Müşteri Adı",
  customerNationality: "Müşteri Uyruğu",
  agentName: "Acente Adı",
  contractDate: "Sözleşme Tarihi",
  listPriceGrossEur: "Liste Fiyatı (Brüt) (EUR)",
  // Opsiyonel — boş bırakılırsa Brüt × 0,85 (otomatik); doluysa manuel sayılır.
  listPriceNetEur: "Liste Fiyatı (Net) (EUR)",
  salePriceEur: "Satış Fiyatı (EUR)",
  // Opsiyonel (boş = 0) — yalnız acenteli satışta pozitif olabilir.
  commissionAmountEur: "Komisyon Tutarı (EUR)",
  extraWorksAmountEur: "Ek İşler Tutarı (EUR)",
  notes: "Notlar",
} as const;

export const INSTALLMENT_COLUMNS = {
  saleSiraNo: "Satış Sıra No",
  installmentNo: "Taksit No",
  dueDate: "Vade Tarihi",
  amountEur: "Tutar (EUR)",
} as const;

// Pre-rename header, still accepted for Liste Fiyatı (Brüt) so older filled-in
// templates keep importing.
export const LEGACY_LIST_PRICE_HEADER = "Liste Fiyatı (EUR)";

export const SALE_HEADER_ROW = Object.values(SALE_COLUMNS);
export const INSTALLMENT_HEADER_ROW = Object.values(INSTALLMENT_COLUMNS);
