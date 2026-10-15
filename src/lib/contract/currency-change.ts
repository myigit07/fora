// Sözleşme para birimi değişikliği — saf, DB'siz (istemci + sunucu ortak).
//
// Kural (CLAUDE.md "Changing the contract currency"): tutarlar ASLA kurla
// çevrilmez ve sessizce aynı rakamla da taşınmaz. Kullanıcı yeni birimde her
// dairenin Satış Fiyatı + Liste Fiyatı (Brüt) (+ gerekirse Liste Fiyatı (Net),
// Komisyon, ek işler, ceza, masraf kalemleri) değerlerini yeniden girer. Taksitler
// önizlemede yeni/eski Satış Fiyatı oranıyla ölçeklenir (yuvarlama farkı son
// taksitte), kullanıcı onaydan önce düzenleyebilir; toplam = Satış Fiyatı şartı
// hem diyalogda hem sunucuda bu modülle doğrulanır.
// Test: `npm run test:currency-change`.

const toCents = (v: number) => Math.round(v * 100);
const fromCents = (c: number) => c / 100;

/** Tutarları kuruşta toplar (float tozu olmadan). */
export function sumMoney(values: readonly number[]): number {
  return fromCents(values.reduce((s, v) => s + toCents(v), 0));
}

/**
 * Taksitleri yeni toplama orantılı ölçekler: her taksit = eski × yeni/eski
 * (kuruşa yuvarlı), yuvarlama farkı SON taksitte → toplam tam olarak `newTotal`.
 * Eski toplam 0 ise (ya da negatif) eşit böler. Boş liste → boş.
 */
export function scaleInstallments(amounts: readonly number[], newTotal: number): number[] {
  if (amounts.length === 0) return [];
  const totalCents = toCents(newTotal);
  const oldCents = amounts.map(toCents);
  const oldTotal = oldCents.reduce((s, c) => s + c, 0);
  const out = oldCents.map((c) =>
    oldTotal > 0 ? Math.round((c * totalCents) / oldTotal) : Math.floor(totalCents / amounts.length)
  );
  const head = out.slice(0, -1).reduce((s, c) => s + c, 0);
  out[out.length - 1] = totalCents - head;
  return out.map(fromCents);
}

export interface CurrencyChangeSaleInput {
  saleId: string;
  salePrice: number;
  listPriceGross: number;
  /** Yalnız Liste Fiyatı (Net) önceden manuelse sorulur; değilse Brüt'ten türetilir. */
  listPriceNet?: number | null;
  /** Acente İle + pazarlıklı toplam YOKSA zorunlu. */
  commissionAmount?: number | null;
  /** Eski değer ≠ 0 ise zorunlu (yeni birimde). */
  extraWorksAmount?: number | null;
  deliveryDelayPenalty?: number | null;
  /** DAIRE_BAZLI: bu dairenin taksitleri (aynı id'ler, tarihler değişmez). */
  installments: { id: string; amount: number }[];
}

export interface CurrencyChangeInput {
  sales: CurrencyChangeSaleInput[];
  /** ORTAK: sözleşme seviyesindeki ortak plan. */
  sharedInstallments: { id: string; amount: number }[];
  /** Pazarlıklı toplam komisyon (yalnız sözleşmede varsa). */
  negotiatedCommissionTotal?: number | null;
  expenseItems: { id: string; amount: number }[];
}

/** Doğrulama için mevcut sözleşmenin yapısı (eski değerler). */
export interface CurrencyChangeShape {
  paymentEntryMode: "DAIRE_BAZLI" | "ORTAK";
  /** Pazarlıklı toplam komisyon var mı (tek toplam sorulur). */
  negotiated: boolean;
  sales: {
    saleId: string;
    label: string;
    isAgentChannel: boolean;
    listPriceNetManual: boolean;
    extraWorksAmount: number;
    deliveryDelayPenalty: number;
    installmentIds: string[];
  }[];
  sharedInstallmentIds: string[];
  /** Yalnız tutarı ≠ 0 olan masraf kalemleri (yeniden girilecekler). */
  expenseItemIds: string[];
}

const positive = (v: number | null | undefined) => typeof v === "number" && Number.isFinite(v) && v > 0;
const nonNegative = (v: number | null | undefined) => typeof v === "number" && Number.isFinite(v) && v >= 0;

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/**
 * Girilen yeni değerler tutarlı mı? İlk hatanın Türkçe metni, yoksa null.
 * Kurallar: her daire tam bir kez; Satış Fiyatı ve Liste Fiyatı (Brüt) > 0;
 * manuel Net > 0; Acente İle'de Komisyon ≥ 0 (pazarlıklıda tek toplam ≥ 0);
 * eskisi ≠ 0 olan ek işler / ceza / masraf kalemi yeni birimde > 0; taksit
 * kümeleri aynı; her taksit > 0; DAIRE_BAZLI'de daire taksit toplamı = Satış
 * Fiyatı, ORTAK'ta ortak plan toplamı = Σ Satış Fiyatı (plan boşsa boş kalır).
 */
export function validateCurrencyChange(shape: CurrencyChangeShape, input: CurrencyChangeInput): string | null {
  if (!sameIds(shape.sales.map((s) => s.saleId), input.sales.map((s) => s.saleId))) {
    return "Sözleşmenin daireleri değişmiş; pencereyi kapatıp yeniden açın.";
  }
  const bySale = new Map(input.sales.map((s) => [s.saleId, s]));
  for (const s of shape.sales) {
    const v = bySale.get(s.saleId)!;
    const where = `Daire ${s.label}`;
    if (!positive(v.salePrice)) return `${where}: yeni Satış Fiyatı'nı girin.`;
    if (!positive(v.listPriceGross)) return `${where}: yeni Liste Fiyatı (Brüt)'ü girin.`;
    if (s.listPriceNetManual && !positive(v.listPriceNet)) return `${where}: yeni Liste Fiyatı (Net)'i girin.`;
    if (s.isAgentChannel && !shape.negotiated && !nonNegative(v.commissionAmount)) {
      return `${where}: yeni Komisyon'u girin.`;
    }
    if (s.extraWorksAmount !== 0 && !positive(v.extraWorksAmount)) return `${where}: yeni ek işler tutarını girin.`;
    if (s.deliveryDelayPenalty !== 0 && !positive(v.deliveryDelayPenalty)) return `${where}: yeni ceza tutarını girin.`;
    if (!sameIds(s.installmentIds, v.installments.map((i) => i.id))) {
      return `${where}: taksit planı değişmiş; pencereyi kapatıp yeniden açın.`;
    }
    if (v.installments.some((i) => !positive(i.amount))) return `${where}: her taksit tutarı sıfırdan büyük olmalı.`;
    if (shape.paymentEntryMode === "DAIRE_BAZLI" && v.installments.length > 0) {
      if (toCents(sumMoney(v.installments.map((i) => i.amount))) !== toCents(v.salePrice)) {
        return `${where}: taksit toplamı yeni Satış Fiyatı'na eşit olmalı.`;
      }
    }
  }
  if (shape.negotiated && !nonNegative(input.negotiatedCommissionTotal)) {
    return "Yeni toplam Komisyon'u (pazarlıklı) girin.";
  }
  if (!sameIds(shape.expenseItemIds, input.expenseItems.map((e) => e.id))) {
    return "Masraf kalemleri değişmiş; pencereyi kapatıp yeniden açın.";
  }
  if (input.expenseItems.some((e) => !positive(e.amount))) return "Her masraf kalemi için yeni tutarı girin.";
  if (!sameIds(shape.sharedInstallmentIds, input.sharedInstallments.map((i) => i.id))) {
    return "Ortak taksit planı değişmiş; pencereyi kapatıp yeniden açın.";
  }
  if (shape.paymentEntryMode === "ORTAK" && input.sharedInstallments.length > 0) {
    if (input.sharedInstallments.some((i) => !positive(i.amount))) return "Her taksit tutarı sıfırdan büyük olmalı.";
    const total = sumMoney(input.sales.map((s) => s.salePrice));
    if (toCents(sumMoney(input.sharedInstallments.map((i) => i.amount))) !== toCents(total)) {
      return "Ortak taksit toplamı yeni Satış Fiyatı toplamına eşit olmalı.";
    }
  }
  return null;
}
