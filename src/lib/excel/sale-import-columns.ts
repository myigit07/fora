export const SATISLAR_SHEET = "Satışlar";
export const TAKSITLER_SHEET = "Taksitler";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 1000;

export const SALE_COLUMNS = {
  siraNo: "Sıra No",
  projectName: "Proje Adı",
  unitNo: "Daire No",
  customerName: "Müşteri Adı",
  customerNationality: "Müşteri Uyruğu",
  agentName: "Emlakçı Adı",
  contractDate: "Sözleşme Tarihi",
  listPriceEur: "Liste Fiyatı (EUR)",
  companyDiscountEur: "Firma İndirimi (EUR)",
  agentCommissionDiscountEur: "Komisyon İndirimi (EUR)",
  extraWorksAmountEur: "Ek İşler Tutarı (EUR)",
  notes: "Notlar",
} as const;

export const INSTALLMENT_COLUMNS = {
  saleSiraNo: "Satış Sıra No",
  installmentNo: "Taksit No",
  dueDate: "Vade Tarihi",
  amountEur: "Tutar (EUR)",
} as const;

export const SALE_HEADER_ROW = Object.values(SALE_COLUMNS);
export const INSTALLMENT_HEADER_ROW = Object.values(INSTALLMENT_COLUMNS);
