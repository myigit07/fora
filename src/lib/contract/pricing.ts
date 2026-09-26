// Satış fiyat / indirim / komisyon modeli — TEK KAYNAK (saf, DB'siz).
//
// Kaydedilen KAYNAK alanlar (Sale): Liste Fiyatı (Brüt), Liste Fiyatı (Net),
// Satış Fiyatı, Komisyon Tutarı. Aşağıdakiler ASLA ayrı kolon olarak saklanmaz;
// her okuma-sitesi (sihirbaz önizlemesi, Sözleşme Kartı, raporlar, Excel, PDF)
// bunları buradan türetir — formül başka hiçbir yerde tekrar yazılmaz:
//   • Baz Fiyat      = Satış Fiyatı − Komisyon Tutarı
//   • Brüt İndirim   = Liste (Brüt) − Satış Fiyatı   → oran / Liste (Brüt)
//   • Net İndirim    = Liste (Net) − Baz Fiyat        → oran / Liste (Net)
//   İki indirim de AYNI yöndedir: liste − gerçekleşen. Gerçekleşen listenin
//   üstündeyse (indirim yok, fazla var) sonuç negatiftir.
//   • Komisyon oranı = Komisyon Tutarı / Satış Fiyatı (yalnız bilgi amaçlı)
//
// Tutarlar kuruşa yuvarlanır; oranlar yuvarlanmaz (gösterimde biçimlenir).
// İndirim tutarı/oranı NEGATİF çıkabilir (satış liste fiyatının üstündeyse) —
// bu normaldir, kırpılmaz. Paydası 0 olan oran NaN yerine 0 döner.
//
// Çok satışlı toplamlarda oran HER ZAMAN toplam tutar / toplam ilgili liste
// fiyatıdır (aggregatePricing) — satış başına oranların ortalaması ALINMAZ.

/** Liste Fiyatı (Net) = Liste Fiyatı (Brüt) × bu oran. Komisyon oranından bağımsızdır. */
export const LISTE_NET_ORANI = 0.85;

export interface DiscountResult {
  /** EUR, kuruşa yuvarlı; negatif olabilir. */
  tutar: number;
  /** tutar / ilgili liste fiyatı; negatif olabilir; payda 0 ise 0. */
  oran: number;
}

/** Kuruşa yuvarla (sıfırdan uzağa yarım). 1,005 gibi float kalıntılarını düzeltir; -0 döndürmez. */
export function roundEur(eur: number): number {
  const cents = Math.round(Math.abs(eur) * 100 + 1e-6);
  const rounded = (Math.sign(eur) * cents) / 100;
  return rounded === 0 ? 0 : rounded;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

export function calcListPriceNet(listPriceGross: number): number {
  return roundEur(listPriceGross * LISTE_NET_ORANI);
}

/**
 * Kaydedilecek Liste Fiyatı (Net): manuel override varsa kullanıcının değeri,
 * yoksa Brüt'ten otomatik. Sunucu otomatik modda istemcinin gönderdiği değere
 * güvenmez, her zaman yeniden hesaplar.
 */
export function resolveListPriceNet(
  listPriceGross: number,
  listPriceNet: number,
  isNetManual: boolean,
): number {
  return isNetManual ? roundEur(listPriceNet) : calcListPriceNet(listPriceGross);
}

export function calcBasePrice(salePrice: number, commissionAmount: number): number {
  return roundEur(salePrice - commissionAmount);
}

export function calcGrossDiscount(listPriceGross: number, salePrice: number): DiscountResult {
  const tutar = roundEur(listPriceGross - salePrice);
  return { tutar, oran: ratio(tutar, listPriceGross) };
}

export function calcNetDiscount(basePrice: number, listPriceNet: number): DiscountResult {
  const tutar = roundEur(listPriceNet - basePrice);
  return { tutar, oran: ratio(tutar, listPriceNet) };
}

export function calcCommissionRate(commissionAmount: number, salePrice: number): number {
  return salePrice > 0 ? commissionAmount / salePrice : 0;
}

/** Bir satışın (veya bir toplamın) kaydedilen kaynak alanları. */
export interface PricingSource {
  listPriceGrossEur: number;
  listPriceNetEur: number;
  salePriceEur: number;
  commissionAmountEur: number;
}

export interface DerivedPricing {
  basePriceEur: number;
  grossDiscount: DiscountResult;
  netDiscount: DiscountResult;
  commissionRate: number;
}

export function derivePricing(src: PricingSource): DerivedPricing {
  const basePriceEur = calcBasePrice(src.salePriceEur, src.commissionAmountEur);
  return {
    basePriceEur,
    grossDiscount: calcGrossDiscount(src.listPriceGrossEur, src.salePriceEur),
    netDiscount: calcNetDiscount(basePriceEur, src.listPriceNetEur),
    commissionRate: calcCommissionRate(src.commissionAmountEur, src.salePriceEur),
  };
}

export type AggregatedPricing = PricingSource & DerivedPricing;

/**
 * Birden fazla satışın toplamı: kaynak alanlar toplanır, türetilenler TOPLAMLARDAN
 * hesaplanır (ağırlıklı oran). Satış başına oran ortalaması bilerek yapılmaz.
 */
export function aggregatePricing(rows: readonly PricingSource[]): AggregatedPricing {
  const totals = rows.reduce<PricingSource>(
    (acc, r) => ({
      listPriceGrossEur: acc.listPriceGrossEur + r.listPriceGrossEur,
      listPriceNetEur: acc.listPriceNetEur + r.listPriceNetEur,
      salePriceEur: acc.salePriceEur + r.salePriceEur,
      commissionAmountEur: acc.commissionAmountEur + r.commissionAmountEur,
    }),
    { listPriceGrossEur: 0, listPriceNetEur: 0, salePriceEur: 0, commissionAmountEur: 0 },
  );
  const rounded: PricingSource = {
    listPriceGrossEur: roundEur(totals.listPriceGrossEur),
    listPriceNetEur: roundEur(totals.listPriceNetEur),
    salePriceEur: roundEur(totals.salePriceEur),
    commissionAmountEur: roundEur(totals.commissionAmountEur),
  };
  return { ...rounded, ...derivePricing(rounded) };
}

export interface ListPriceUpdates {
  listPriceGrossEur: number;
  listPriceGrossManual: boolean;
  /** Yalnız Net henüz manuel değilse set edilir (Brüt'ü izler). */
  listPriceNetEur?: number;
}

/**
 * Formda Brüt değiştiğinde (kullanıcı yazdı ya da Daire Kartı'ndan geldi)
 * uygulanacak alanlar. Net, manuel override edilmediği sürece her Brüt
 * değişikliğinde yeniden hesaplanır; manuel ise hiç dokunulmaz.
 */
export function nextListPrices(
  listPriceGross: number,
  isGrossManual: boolean,
  isNetManual: boolean,
): ListPriceUpdates {
  return {
    listPriceGrossEur: listPriceGross,
    listPriceGrossManual: isGrossManual,
    ...(isNetManual ? {} : { listPriceNetEur: calcListPriceNet(listPriceGross) }),
  };
}

/** Kaynak alanlarını taşıyan bir satış satırı (Prisma ya da rapor tipi). */
export interface SalePricingRow {
  listPriceGrossEur: number;
  listPriceNetEur: number;
  salePriceEur: number;
  commissionAmountEur: number;
  salesChannel?: string | null;
}

/**
 * Okuma-sitelerinin türetmeye verdiği kaynak: komisyon YALNIZ ACENTE_ILE
 * satışında sayılır — komisyon görünürlüğü kuralıyla aynı kapı. Böylece kanalı
 * doğrudan/boş olan (ör. eski içe aktarılmış) bir satırda gizli komisyon, Baz
 * Fiyat ya da Net İndirim üzerinden dolaylı olarak sızmaz.
 */
export function toPricingSource(row: SalePricingRow): PricingSource {
  return {
    listPriceGrossEur: row.listPriceGrossEur,
    listPriceNetEur: row.listPriceNetEur,
    salePriceEur: row.salePriceEur,
    commissionAmountEur: row.salesChannel === "ACENTE_ILE" ? row.commissionAmountEur : 0,
  };
}
