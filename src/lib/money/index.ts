// Çoklu para birimi — TEK KAYNAK (saf, DB'siz, istemci-güvenli).
//
// Bkz. CLAUDE.md "Çoklu para birimi kuralları". Buradaki fonksiyonlar dışında
// hiçbir yerde kur çarpımı / EUR dönüşümü / kur farkı formülü yazılmaz.
//
// Kur yönü (CLAUDE.md "Exchange-rate convention" ile aynı): her kur
// "1 birim X kaç EUR eder" (X→EUR) yönünde tutulur — örn. TRY için 0,0243.
// Ekranda piyasa gösterimi "1 EUR = X" (tersi) yalnız görüntü sınırında üretilir.
// Kur, ekranda gösterilen yuvarlanmış değerden ASLA geri hesaplanmaz.
//
// Hassasiyet: kurlar JS number (IEEE-754 double, ~15-16 anlamlı basamak) ile
// hesaplanır ve DB'de Decimal olarak saklanır; tutarlar kuruşa yuvarlanır
// (roundEur — fiyat modeliyle aynı yuvarlama kuralı).
//
// Gerçekleşen / gerçekleşmemiş ayrımı:
//   • Gerçekleşmemiş tutarlar (satış, kalan borç, vadesi geçmiş, beklenen)
//     sözleşme kuruyla (Contract.eurRate) EUR'ya çevrilir → toEur.
//   • Gerçekleşen tutarlar (tahsilat, komisyon ödemesi) ödeme günü kuruyla
//     çevrilmiş kendi amountEur alanlarını taşır → resolvePaymentAmounts.
//   • Kur farkı = amountEur − contractAmount × sözleşme kuru → fxDiff.

import { roundEur } from "@/lib/contract/pricing";
import { distributeByPriceRatio } from "@/lib/contract/distribute";

export const EUR = "EUR";

/**
 * Sözleşme para birimi seçimi (EUR dışı sözleşme) açık mı? Faz 2 commit 10'da
 * açıldı: sihirbazda "Sözleşme Para Birimi" seçicisi ve Sözleşme Kartı'nda "Para
 * birimini değiştir" görünür; sunucu katalog ∩ TCMB birimlerini kabul eder.
 * false yapılırsa ikisi de gizlenir ve sunucu EUR dışı sözleşmeyi reddeder.
 */
export const CONTRACT_CURRENCY_SELECTION_ENABLED = true;

/**
 * Liste Fiyatı (Brüt) "manuel" mi (sarı uyarı: "Liste Fiyatı'nı (Brüt) manuel
 * değiştiriyorsunuz.")? Fiyat elle değiştiyse YA DA sözleşme para birimi dairenin
 * liste fiyatı para biriminden farklıysa — fiyat asla otomatik çevrilmez, sayı
 * aynen taşınır ve kullanıcı uyarılır (CLAUDE.md "Çoklu para birimi kuralları").
 */
export function isListPriceManual(
  editedByHand: boolean,
  contractCurrency: string,
  apartmentListPriceCurrency: string | null | undefined
): boolean {
  return editedByHand || (apartmentListPriceCurrency ?? EUR) !== contractCurrency;
}

/** Kuruşa yuvarla — tüm para birimleri için aynı kural (pricing.ts roundEur). */
export const roundMoney = roundEur;

function assertRate(rate: number, label: string): void {
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Geçersiz kur (${label}): ${rate}`);
  }
}

/**
 * Sözleşme para birimindeki bir tutarı sözleşme kuruyla EUR'ya çevirir
 * (gerçekleşmemiş tutarlar için). eurRate = 1 birim sözleşme para birimi kaç EUR.
 */
export function toEur(amount: number, eurRate: number): number {
  assertRate(eurRate, "sözleşme");
  if (eurRate === 1) return roundMoney(amount);
  return roundMoney(amount * eurRate);
}

export interface ShareInput {
  id: string;
  /** Sözleşme para birimindeki satış fiyatı (ağırlık). */
  price: number;
}

export interface EurShare {
  id: string;
  amountEur: number;
}

/**
 * Sözleşmenin EUR toplamı = round(Σ fiyat × kur); daire payları bu toplamdan
 * largest-remainder (distributeByPriceRatio) ile dağıtılır, böylece payların
 * toplamı sözleşme EUR toplamını kuruşu kuruşuna tutar. Ağırlıklar iptaller
 * DAHİL sözleşmenin tüm dairelerinin fiyatlarıdır (çağıran hepsini verir), böylece
 * bir daire iptal edilince diğerlerinin payı değişmez.
 *
 * EUR sözleşmede (kur 1) paylar doğrudan fiyatlardır — eski davranış birebir.
 */
export function contractEurShares(sales: readonly ShareInput[], eurRate: number): EurShare[] {
  assertRate(eurRate, "sözleşme");
  if (eurRate === 1) {
    return sales.map((s) => ({ id: s.id, amountEur: roundMoney(s.price) }));
  }
  const total = contractEurTotal(
    sales.map((s) => s.price),
    eurRate
  );
  return distributeByPriceRatio(
    total,
    sales.map((s) => ({ id: s.id, priceEur: s.price }))
  ).map((s) => ({ id: s.id, amountEur: s.amountEur }));
}

/** Sözleşmenin EUR toplamı: round(Σ fiyat × kur). */
export function contractEurTotal(prices: readonly number[], eurRate: number): number {
  const total = prices.reduce((sum, p) => sum + p, 0);
  return toEur(total, eurRate);
}

/**
 * Manuel sözleşme kuru: kullanıcı toplam Satış Fiyatı'nın EUR karşılığını girer,
 * kur bundan türetilir (1 birim sözleşme para birimi = eurTotal / contractTotal EUR).
 * round(contractTotal × kur) === eurTotal garanti edilir (birim testli).
 */
export function deriveManualRate(eurTotal: number, contractTotal: number): number {
  if (!Number.isFinite(contractTotal) || contractTotal <= 0) {
    throw new Error("Kur türetmek için Satış Fiyatı toplamı pozitif olmalıdır.");
  }
  if (!Number.isFinite(eurTotal) || eurTotal <= 0) {
    throw new Error("EUR karşılığı pozitif olmalıdır.");
  }
  return eurTotal / contractTotal;
}

export type RateMode = "MERKEZ_BANKASI" | "MANUEL";

export interface PaymentAmountsInput {
  /** Ödemenin kendi para birimindeki tutarı. */
  originalAmount: number;
  originalCurrency: string;
  contractCurrency: string;
  /** Kullanıcının seçtiği mod. */
  mode: RateMode;
  /**
   * Ödeme günü TCMB kurları (X→EUR). null = TCMB'ye ulaşılamadı / kod yok.
   * EUR için verilmesi gerekmez (her zaman 1).
   */
  dailyEurRates: { original: number | null; contract: number | null };
  /** MANUEL modda (ödeme ≠ sözleşme birimi) kullanıcının girdiği sözleşme karşılığı. */
  manualContractAmount?: number | null;
  /** TCMB yokken (ödeme ≠ EUR) kullanıcının elle girdiği EUR karşılığı. */
  manualAmountEur?: number | null;
}

export interface PaymentAmounts {
  /** Borçtan (sözleşme para birimindeki taksit/kalan) düşen tutar. */
  contractAmount: number;
  /** Gerçek EUR — ödeme günü kuruyla (orijinal→EUR). */
  amountEur: number;
  /** Kullanılan orijinal→EUR kuru (orijinal EUR ise 1). */
  exchangeRate: number;
  /** Kullanılan orijinal→sözleşme kuru (aynı birimse 1). */
  contractRate: number;
  /** Elle girilen herhangi bir değer (sözleşme karşılığı ya da EUR) varsa MANUEL. */
  exchangeRateType: RateMode;
}

function rateOf(currency: string, rate: number | null): number | null {
  if (currency === EUR) return 1;
  return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
}

function positive(value: number | null | undefined, message: string): number {
  if (value == null || !Number.isFinite(value) || value <= 0) throw new Error(message);
  return value;
}

/**
 * Bir tahsilatın / komisyon ödemesinin / ek iş tahsilatının tutarlarını çözer
 * (CLAUDE.md kuralları, Karar 2 ve 4):
 *   • amountEur = orijinal × o günün TCMB kuru (orijinal→EUR); orijinal EUR ise
 *     tam tutar. TCMB yoksa kullanıcının girdiği EUR karşılığı (MANUEL).
 *   • contractAmount: aynı birimse orijinal tutar; OTOMATİK modda TCMB çapraz
 *     kuru (orijinal→EUR ÷ sözleşme→EUR); MANUEL modda kullanıcının girdiği
 *     sözleşme karşılığı.
 * Tutarlar kuruşa yuvarlanır. Eksik girdi → açıklayıcı Türkçe hata.
 */
export function resolvePaymentAmounts(input: PaymentAmountsInput): PaymentAmounts {
  const original = positive(input.originalAmount, "Tutar pozitif olmalıdır.");
  const origRate = rateOf(input.originalCurrency, input.dailyEurRates.original);
  const contractEurRate = rateOf(input.contractCurrency, input.dailyEurRates.contract);
  let manual = false;
  // EUR sözleşmede sözleşme karşılığı zaten EUR'dur: elle girilen tek değer iki
  // alanı da besler (kullanıcıya aynı tutar iki kez sorulmaz).
  const contractIsEur = input.contractCurrency === EUR;
  const manualEur =
    input.manualAmountEur ?? (contractIsEur ? input.manualContractAmount : null);
  const manualContract =
    input.manualContractAmount ?? (contractIsEur ? input.manualAmountEur : null);

  // ── EUR karşılığı ──────────────────────────────────────────────────────────
  let amountEur: number;
  let exchangeRate: number;
  if (input.originalCurrency === EUR) {
    amountEur = roundMoney(original);
    exchangeRate = 1;
  } else if (origRate != null) {
    amountEur = roundMoney(original * origRate);
    exchangeRate = origRate;
  } else {
    amountEur = roundMoney(
      positive(
        manualEur,
        "Merkez Bankası kuru alınamadı. Lütfen EUR karşılığını elle girin."
      )
    );
    exchangeRate = amountEur / original;
    manual = true;
  }

  // ── Sözleşme para birimi karşılığı (borçtan düşen) ─────────────────────────
  let contractAmount: number;
  let contractRate: number;
  if (input.originalCurrency === input.contractCurrency) {
    contractAmount = roundMoney(original);
    contractRate = 1;
  } else if (input.mode === "MERKEZ_BANKASI" && origRate != null && contractEurRate != null) {
    contractRate = origRate / contractEurRate;
    contractAmount = roundMoney(original * contractRate);
  } else {
    contractAmount = roundMoney(
      positive(
        manualContract,
        `Sözleşme para birimindeki (${input.contractCurrency}) karşılığı girin.`
      )
    );
    contractRate = contractAmount / original;
    manual = true;
  }

  return {
    contractAmount,
    amountEur,
    exchangeRate,
    contractRate,
    // Yalnız gerçekten elle girilmiş bir değer varsa MANUEL — aynı birimli bir
    // ödemede MANUEL seçmek girilecek bir şey bırakmaz, EUR yine TCMB'dendir.
    exchangeRateType: manual ? "MANUEL" : "MERKEZ_BANKASI",
  };
}

/**
 * Kur farkı (EUR) = ödemenin gerçek EUR'su − aynı ödemenin sözleşme kuruyla EUR'su.
 * Pozitif = kazanç (yeşil), negatif = zarar (kırmızı).
 */
export function fxDiff(amountEur: number, contractAmount: number, contractEurRate: number): number {
  assertRate(contractEurRate, "sözleşme");
  return roundMoney(amountEur - contractAmount * contractEurRate);
}

// ── Biçimlendirme ────────────────────────────────────────────────────────────

const INTEGER_FMT = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Para gösterimi. EUR uygulamanın mevcut biçimini birebir korur ("€ 250.000",
 * formatEUR ile aynı); diğer para birimleri kodlarıyla ("125.000 USD").
 */
export function formatMoney(
  amount: number | string,
  currency: string = EUR,
  /** Varsayılan 0 (uygulama standardı). Kur farkı gibi küçük tutarlar için 2. */
  fractionDigits: 0 | 2 = 0
): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  const formatted =
    fractionDigits === 0
      ? INTEGER_FMT.format(Math.round(n))
      : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === EUR ? `€ ${formatted}` : `${formatted} ${currency}`;
}

/**
 * PDF satır hücreleri (metin): birincil tutar + EUR dışıysa ALT SATIRDA parantezli
 * ikincil tutar ("€ 100.000\n(4.800.000 TRY)"). Aynı birimdeyse yalnız birincil.
 * Parantez yalnız satır bazlı tablolarda — toplam satırlarında kullanılmaz.
 */
export function formatMoneyPairText(
  value: number,
  currency: string,
  secondaryValue: number | null | undefined,
  secondaryCurrency: string
): string {
  const main = formatMoney(value, currency);
  if (secondaryValue == null || secondaryCurrency === currency) return main;
  return `${main}\n(${formatMoney(secondaryValue, secondaryCurrency)})`;
}

/** Etiketlerde kullanılan kısa gösterim: EUR → "€", diğerleri kod ("USD"). */
export function currencySymbol(currency: string): string {
  return currency === EUR ? "€" : currency;
}

/** Sözleşme kuru bilgisi: "1 EUR = 41,20 TRY · TCMB · 28.09.2026" ya da "… · Manuel". EUR → null. */
export function formatContractRateInfo(
  eurRate: number,
  currency: string,
  rateSource: "MERKEZ_BANKASI" | "MANUEL" | null,
  rateDate: Date | null
): string | null {
  const rate = formatRate(eurRate, currency);
  if (!rate) return null;
  if (rateSource === "MANUEL") return `${rate} · Manuel`;
  const d = rateDate ? ` · ${rateDate.toISOString().slice(0, 10).split("-").reverse().join(".")}` : "";
  return `${rate} · TCMB${d}`;
}

/**
 * Kur gösterimi (piyasa yönü): X→EUR saklanan kurdan "1 EUR = 41,2034 TRY".
 * EUR için null.
 */
export function formatRate(eurRate: number, currency: string): string | null {
  if (currency === EUR) return null;
  if (!Number.isFinite(eurRate) || eurRate <= 0) return null;
  const market = (1 / eurRate).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  return `1 EUR = ${market} ${currency}`;
}
