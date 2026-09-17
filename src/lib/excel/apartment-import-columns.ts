// Daireler (apartments) toplu Excel içe aktarma — sütun/sayfa sabitleri.
// Satış içe aktarma deseniyle (sale-import-columns.ts) birebir aynı yapıda.
export const DAIRELER_SHEET = "Daireler";

export const MAX_APARTMENT_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_APARTMENT_IMPORT_ROWS = 2000;

export const APARTMENT_COLUMNS = {
  siraNo: "Sıra No",
  projectName: "Proje Adı",
  unitNo: "Daire No",
  floor: "Kat",
  // Tip ve Cephe şirket kataloğundan (ApartmentTypeOption / FacadeOption) İSİMLE
  // eşleşir — katalogda olmayan değer satırı geçersiz kılar (katalog sabit).
  type: "Tip",
  orientation: "Cephe",
  areaM2: "Brüt m²",
  netAreaM2: "Net m²",
  bathroomCount: "Banyo Adedi",
  balconyCount: "Balkon Adedi",
  listPriceEur: "Liste Fiyatı (EUR)",
  // Yalnız Müsait / Rezerve — "Satıldı" içe aktarmayla verilemez (gerçek satıştan
  // türetilir). Boş bırakılırsa Müsait kabul edilir.
  status: "Durum (Müsait/Rezerve)",
} as const;

export const APARTMENT_HEADER_ROW = Object.values(APARTMENT_COLUMNS);
