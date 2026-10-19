// Ödeme yazma yolu (yalnız sunucu) — tahsilat, komisyon ödemesi ve ek iş
// tahsilatının TEK çözücüsü. Ödeme günü TCMB kurlarını alır ve saf
// src/lib/money resolvePaymentAmounts'a verir; önizleme (previewPayment) ile
// kayıt aynı fonksiyonu kullanır, böylece ekranda görülen = kaydedilen.
// Bkz. CLAUDE.md "Çoklu para birimi kuralları".
import { prisma } from "@/lib/prisma";
import { EUR, resolvePaymentAmounts, type PaymentAmounts } from "@/lib/money";
import { getTcmbBulletin, TcmbUnavailableError } from "@/lib/tcmb";
import {
  eurRateFromBulletin,
  isTcmbSupportedCurrency,
  keyToDbDate,
  TcmbCurrencyNotFoundError,
} from "@/lib/tcmb-core";
import { UserError } from "@/lib/user-error";
/** Ödeme formu girdisi (satislar/[id]/schema.ts paymentFormSchema ile aynı şekil). */
export interface PaymentFormValues {
  date: Date;
  originalCurrency: string;
  originalAmount: number;
  exchangeRateType: "MERKEZ_BANKASI" | "MANUEL";
  manualContractAmount?: number;
  manualAmountEur?: number;
}

/** TCMB durumu — önizlemede elle giriş alanlarını açmak için. */
export type TcmbStatus = "not-needed" | "ok" | "unavailable";

export interface ResolvedPayment extends PaymentAmounts {
  originalAmount: number;
  originalCurrency: string;
  /** Kullanılan TCMB bülteninin tarihi (@db.Date); elle/EUR → null. */
  rateDate: Date | null;
  tcmbStatus: TcmbStatus;
}

export interface DailyRates {
  /** X→EUR; null = TCMB'ye ulaşılamadı ya da bültende kod yok. */
  original: number | null;
  contract: number | null;
  rateDate: Date | null;
  tcmbStatus: TcmbStatus;
}

/** Ödeme günü TCMB kurları (gerekiyorsa). TCMB'ye ulaşılamaması hata değildir. */
export async function getDailyRates(
  date: Date,
  originalCurrency: string,
  contractCurrency: string
): Promise<DailyRates> {
  if (originalCurrency === EUR && contractCurrency === EUR) {
    return { original: 1, contract: 1, rateDate: null, tcmbStatus: "not-needed" };
  }
  try {
    const bulletin = await getTcmbBulletin(date);
    const rateOf = (code: string) => {
      if (code === EUR) return 1;
      try {
        return eurRateFromBulletin(bulletin, code);
      } catch (e) {
        if (e instanceof TcmbCurrencyNotFoundError) return null;
        throw e;
      }
    };
    const original = rateOf(originalCurrency);
    const contract = rateOf(contractCurrency);
    const ok = original != null && contract != null;
    return {
      original,
      contract,
      rateDate: ok ? keyToDbDate(bulletin.bulletinDate) : null,
      tcmbStatus: ok ? "ok" : "unavailable",
    };
  } catch (e) {
    if (!(e instanceof TcmbUnavailableError)) throw e;
    return { original: null, contract: null, rateDate: null, tcmbStatus: "unavailable" };
  }
}

/**
 * Formdan gelen ödemeyi sözleşme para birimine göre çözer. Eksik elle giriş
 * → açıklayıcı Türkçe hata (fırlatır). TCMB'ye ulaşılamaması HATA değildir:
 * kurlar null gider, resolvePaymentAmounts elle girilen değeri ister (Karar 4).
 * `rates` verilirse (önizleme) TCMB yeniden sorgulanmaz.
 */
export async function resolvePaymentForWrite(
  values: PaymentFormValues,
  contractCurrency: string,
  rates?: DailyRates,
  /** Sözleşmenin kilitli kuru (sözleşme→EUR) — Manuel Karşılıkta TCMB yoksa yedek. */
  contractLockedEurRate?: number | null
): Promise<ResolvedPayment> {
  const { original, contract, rateDate, tcmbStatus } =
    rates ?? (await getDailyRates(values.date, values.originalCurrency, contractCurrency));

  const amounts = resolvePaymentAmounts({
    originalAmount: values.originalAmount,
    originalCurrency: values.originalCurrency,
    contractCurrency,
    mode: values.exchangeRateType,
    dailyEurRates: { original, contract },
    manualContractAmount: values.manualContractAmount ?? null,
    manualAmountEur: values.manualAmountEur ?? null,
    contractLockedEurRate: contractLockedEurRate ?? null,
  });

  return {
    ...amounts,
    originalAmount: values.originalAmount,
    originalCurrency: values.originalCurrency,
    rateDate,
    tcmbStatus,
  };
}

/**
 * Denetim kaydına eklenecek not: EUR dışı sözleşmede Manuel Karşılık kaydının EUR
 * değeri TCMB yerine sözleşme kuruyla hesaplandıysa (yalnız raporları etkiler).
 */
export function eurSourceAuditNote(p: Pick<ResolvedPayment, "eurFromContractRate">) {
  return p.eurFromContractRate
    ? { "EUR değeri kaynağı": "Sözleşme kuru (Merkez Bankası kuruna ulaşılamadı)" }
    : {};
}

/** Prisma'ya yazılacak ortak ödeme alanları. */
export function paymentDbFields(p: ResolvedPayment) {
  return {
    amountEur: p.amountEur,
    contractAmount: p.contractAmount,
    originalAmount: p.originalAmount,
    originalCurrency: p.originalCurrency,
    exchangeRateType: p.exchangeRateType,
    exchangeRate: p.exchangeRate,
    contractRate: p.contractRate,
    rateDate: p.rateDate,
  };
}

/**
 * Ödeme formu para birimi seçenekleri: firmanın aktif CurrencyOption kataloğu ∩
 * TCMB'nin desteklediği kodlar (Karar 9), katalog sırasıyla. `keep` içindeki
 * kodlar (sözleşme para birimi, düzenlenen kaydın mevcut para birimi) her zaman
 * eklenir — pasife alınmış bir değer düzenlemede kaybolmaz.
 */
export async function getPaymentCurrencyOptions(
  companyId: string,
  keep: string[] = []
): Promise<string[]> {
  const rows = await prisma.currencyOption.findMany({
    where: { companyId, isActive: true },
    select: { name: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const out = rows.map((r) => r.name).filter(isTcmbSupportedCurrency);
  for (const k of keep) if (k && !out.includes(k)) out.push(k);
  return out;
}

/** Sunucu doğrulaması: seçilen para birimi izinli mi? */
export async function assertPaymentCurrencyAllowed(
  companyId: string,
  currency: string,
  keep: string[] = []
): Promise<void> {
  const allowed = await getPaymentCurrencyOptions(companyId, keep);
  if (!allowed.includes(currency)) {
    throw new UserError(`"${currency}" para birimi kullanılamaz.`);
  }
}
