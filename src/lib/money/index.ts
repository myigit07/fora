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
import { UserError } from "@/lib/user-error";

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
    throw new UserError(`Geçersiz kur (${label}): ${rate}`);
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
    throw new UserError("Kur türetmek için Satış Fiyatı toplamı pozitif olmalıdır.");
  }
  if (!Number.isFinite(eurTotal) || eurTotal <= 0) {
    throw new UserError("EUR karşılığı pozitif olmalıdır.");
  }
  return eurTotal / contractTotal;
}

export type RateMode = "MERKEZ_BANKASI" | "MANUEL";

export interface PaymentAmountsInput {
  /** Ödemenin kendi para birimindeki tutarı. */
  originalAmount: number;
  originalCurrency: string;
  contractCurrency: string;
  /** Kullanıcının seçtiği mod: Merkez Bankası ya da Manuel Karşılık. */
  mode: RateMode;
  /**
   * Ödeme günü TCMB kurları (X→EUR). null = TCMB'ye ulaşılamadı / kod yok.
   * EUR için verilmesi gerekmez (her zaman 1).
   */
  dailyEurRates: { original: number | null; contract: number | null };
  /** Manuel Karşılık: kullanıcının sözleşme para biriminde girdiği tutar. */
  manualContractAmount?: number | null;
  /** Merkez Bankası modunda TCMB yokken (ödeme ≠ EUR) elle girilen EUR karşılığı. */
  manualAmountEur?: number | null;
  /**
   * Sözleşmenin KİLİTLİ kuru (sözleşme birimi→EUR). Yalnız EUR dışı sözleşmede
   * Manuel Karşılık kaydında ödeme günü TCMB kuru alınamazsa EUR değeri (yalnız
   * raporlar için) bununla hesaplanır.
   */
  contractLockedEurRate?: number | null;
}

export interface PaymentAmounts {
  /** Borçtan (sözleşme para birimindeki taksit/kalan) düşen tutar. */
  contractAmount: number;
  /** EUR değeri — raporlar ve kur farkı için (kaynağı moda göre, bkz. resolvePaymentAmounts). */
  amountEur: number;
  /** Kullanılan orijinal→EUR kuru (orijinal EUR ise 1; Manuel Karşılıkta türetilen). */
  exchangeRate: number;
  /** Kullanılan orijinal→sözleşme kuru (aynı birimse 1). */
  contractRate: number;
  /** Elle girilen herhangi bir değer (Manuel Karşılık ya da EUR) varsa MANUEL. */
  exchangeRateType: RateMode;
  /**
   * EUR dışı sözleşmede Manuel Karşılık kaydının EUR değeri TCMB yerine
   * sözleşmenin kilitli kuruyla hesaplandı (TCMB'ye ulaşılamadı). Uyarı + denetim.
   */
  eurFromContractRate: boolean;
}

function rateOf(currency: string, rate: number | null): number | null {
  if (currency === EUR) return 1;
  return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
}

function positive(value: number | null | undefined, message: string): number {
  if (value == null || !Number.isFinite(value) || value <= 0) throw new UserError(message);
  return value;
}

/**
 * Bir tahsilatın / komisyon ödemesinin / ek iş tahsilatının tutarlarını çözer.
 *
 * MERKEZ_BANKASI (değişmedi):
 *   • contractAmount: aynı birimse orijinal; değilse TCMB çapraz kuru
 *     (orijinal→EUR ÷ sözleşme→EUR). TCMB yoksa elle girilen sözleşme karşılığı.
 *   • amountEur = orijinal × o günün TCMB kuru; orijinal EUR ise tam tutar; TCMB
 *     yoksa elle girilen EUR karşılığı.
 *
 * MANUEL ("Manuel Karşılık", ödeme birimi ≠ sözleşme birimi) — kur alanı yok:
 *   • contractAmount = kullanıcının sözleşme biriminde girdiği tutar (borçtan düşen).
 *   • amountEur: ödeme EUR ise ödenen tutar; EUR sözleşmede = girilen tutar (kur
 *     farkı 0); EUR dışı sözleşmede = girilen tutar × ödeme günü TCMB kuru
 *     (sözleşme→EUR), TCMB yoksa sözleşmenin kilitli kuru (eurFromContractRate).
 *     EUR değeri borcu ASLA etkilemez; formda gösterilmez.
 *
 * Tutarlar kuruşa yuvarlanır. Eksik girdi → açıklayıcı Türkçe hata.
 */
export function resolvePaymentAmounts(input: PaymentAmountsInput): PaymentAmounts {
  const original = positive(input.originalAmount, "Tutar pozitif olmalıdır.");
  const origRate = rateOf(input.originalCurrency, input.dailyEurRates.original);
  const contractEurRate = rateOf(input.contractCurrency, input.dailyEurRates.contract);
  const sameCurrency = input.originalCurrency === input.contractCurrency;
  const contractIsEur = input.contractCurrency === EUR;
  const manualKarsilik = input.mode === "MANUEL" && !sameCurrency;
  let manual = false;
  let eurFromContractRate = false;

  // Merkez Bankası modu, TCMB yok: mesaj sırası/metni eskisiyle aynı — önce EUR
  // karşılığı istenir (EUR sözleşmede tek elle giriş iki alanı da besler).
  if (
    !manualKarsilik &&
    input.originalCurrency !== EUR &&
    origRate == null &&
    input.manualAmountEur == null &&
    !(contractIsEur && input.manualContractAmount != null)
  ) {
    throw new UserError("Merkez Bankası kuru alınamadı. Lütfen EUR karşılığını elle girin.");
  }

  // ── Sözleşme para birimi karşılığı (borçtan düşen) ─────────────────────────
  let contractAmount: number;
  let contractRate: number;
  if (sameCurrency) {
    contractAmount = roundMoney(original);
    contractRate = 1;
  } else if (!manualKarsilik && origRate != null && contractEurRate != null) {
    contractRate = origRate / contractEurRate;
    contractAmount = roundMoney(original * contractRate);
  } else {
    contractAmount = roundMoney(
      positive(
        input.manualContractAmount ?? (contractIsEur ? input.manualAmountEur : null),
        manualKarsilik
          ? `Manuel karşılığı sözleşme para biriminde (${input.contractCurrency}) girin.`
          : `Sözleşme para birimindeki (${input.contractCurrency}) karşılığı girin.`
      )
    );
    contractRate = contractAmount / original;
    manual = true;
  }

  // ── EUR değeri ─────────────────────────────────────────────────────────────
  let amountEur: number;
  if (input.originalCurrency === EUR) {
    amountEur = roundMoney(original);
  } else if (manualKarsilik) {
    if (contractIsEur) {
      amountEur = contractAmount;
    } else if (contractEurRate != null) {
      amountEur = roundMoney(contractAmount * contractEurRate);
    } else {
      const locked = positive(
        input.contractLockedEurRate,
        "Merkez Bankası kuru alınamadı ve sözleşme kuru bulunamadı."
      );
      amountEur = roundMoney(contractAmount * locked);
      eurFromContractRate = true;
    }
  } else if (origRate != null) {
    amountEur = roundMoney(original * origRate);
  } else {
    amountEur = roundMoney(
      positive(
        input.manualAmountEur ?? (contractIsEur ? input.manualContractAmount : null),
        "Merkez Bankası kuru alınamadı. Lütfen EUR karşılığını elle girin."
      )
    );
    manual = true;
  }
  // Kullanılan orijinal→EUR kuru: TCMB'den geldiyse o kur, aksi hâlde tutarlardan.
  const exchangeRate =
    input.originalCurrency === EUR
      ? 1
      : !manualKarsilik && origRate != null
        ? origRate
        : amountEur / original;

  return {
    contractAmount,
    amountEur,
    exchangeRate,
    contractRate,
    // Yalnız gerçekten elle girilmiş bir değer varsa MANUEL — aynı birimli bir
    // ödemede MANUEL seçmek girilecek bir şey bırakmaz, EUR yine TCMB'dendir.
    exchangeRateType: manual ? "MANUEL" : "MERKEZ_BANKASI",
    eurFromContractRate,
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
