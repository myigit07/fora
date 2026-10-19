// Sözleşme kuru (yalnız sunucu) — sözleşmenin TEK para birimi ve kilitli
// orijinal→EUR kuru. Bkz. CLAUDE.md "Çoklu para birimi kuralları":
//   • EUR sözleşme → kur 1, kaynak yok.
//   • MERKEZ_BANKASI → sözleşme tarihinin (Europe/Istanbul) TCMB bülteni.
//   • MANUEL → kullanıcı toplam Satış Fiyatı'nın EUR karşılığını girer, kur
//     bundan türetilir (money.deriveManualRate; round(Σ fiyat × kur) = girilen).
// Kur sözleşmeye KİLİTLENİR: fiyat değişse / daire eklense de değişmez; yalnız
// "Kuru düzenle" (updateContractRate) ile, audit log'lu olarak değişir.
import { CONTRACT_CURRENCY_SELECTION_ENABLED, EUR, deriveManualRate, roundMoney } from "@/lib/money";
import { getTcmbEurRate, TcmbUnavailableError, type TcmbDeps } from "@/lib/tcmb";
import { keyToDbDate, TcmbCurrencyNotFoundError } from "@/lib/tcmb-core";
import { getPaymentCurrencyOptions } from "@/lib/payments";
import { UserError } from "@/lib/user-error";

export type ContractRateMode = "MERKEZ_BANKASI" | "MANUEL";

export interface ContractRateInput {
  currency: string;
  rateMode: ContractRateMode;
  contractDate: Date;
  /** Sözleşmedeki TÜM dairelerin (iptaller dahil) Satış Fiyatı toplamı. */
  saleTotal: number;
  manualEurTotal?: number | null;
}

export interface ContractRateFields {
  currency: string;
  eurRate: number;
  rateSource: ContractRateMode | null;
  rateDate: Date | null;
  manualEurTotal: number | null;
}

export const EUR_CONTRACT_RATE: ContractRateFields = {
  currency: EUR,
  eurRate: 1,
  rateSource: null,
  rateDate: null,
  manualEurTotal: null,
};

/** Sözleşme para birimi izinli mi (katalog ∩ TCMB; seçici bayrağı kapalıysa yalnız EUR). */
export async function assertContractCurrencyAllowed(companyId: string, currency: string): Promise<void> {
  if (currency === EUR) return;
  if (!CONTRACT_CURRENCY_SELECTION_ENABLED) {
    throw new UserError("EUR dışı sözleşme henüz etkin değil.");
  }
  const allowed = await getPaymentCurrencyOptions(companyId);
  if (!allowed.includes(currency)) {
    throw new UserError(`"${currency}" sözleşme para birimi olarak kullanılamaz.`);
  }
}

/**
 * Sözleşme kurunu çözer; eksik/yanlış girdi → açıklayıcı Türkçe hata.
 * `deps` yalnız testler içindir (sahte TCMB / önbellek).
 */
export async function resolveContractRate(
  input: ContractRateInput,
  deps?: TcmbDeps
): Promise<ContractRateFields> {
  if (input.currency === EUR) return EUR_CONTRACT_RATE;

  if (input.rateMode === "MANUEL") {
    if (input.manualEurTotal == null || !(input.manualEurTotal > 0)) {
      throw new UserError("Manuel kur için Satış Fiyatı'nın EUR karşılığını girin.");
    }
    const eurTotal = roundMoney(input.manualEurTotal);
    return {
      currency: input.currency,
      eurRate: deriveManualRate(eurTotal, input.saleTotal),
      rateSource: "MANUEL",
      rateDate: null,
      manualEurTotal: eurTotal,
    };
  }

  try {
    const { rate, bulletinDate } = await getTcmbEurRate(input.contractDate, input.currency, deps);
    return {
      currency: input.currency,
      eurRate: rate,
      rateSource: "MERKEZ_BANKASI",
      rateDate: bulletinDate ? keyToDbDate(bulletinDate) : null,
      manualEurTotal: null,
    };
  } catch (e) {
    if (e instanceof TcmbUnavailableError || e instanceof TcmbCurrencyNotFoundError) {
      throw new UserError(
        "Merkez Bankası kuru alınamadı. Manuel kura geçip Satış Fiyatı'nın EUR karşılığını girin."
      );
    }
    throw e;
  }
}

/**
 * Sözleşmeden çıkarılan daire kendi sözleşmesine taşınırken para birimi + KİLİTLİ
 * kur aynen gider (fiyatlar sözleşme birimindedir; varsayılan EUR'ya düşmesi
 * fiyatları yanlış birimde yorumlatırdı). manualEurTotal taşınmaz: o, eski
 * sözleşmenin TAMAMI için girilmiş bir izdi, yeni sözleşmenin toplamı değildir.
 */
export function copyContractRateFields(c: {
  currency: string;
  eurRate: unknown;
  rateSource: ContractRateMode | null;
  rateDate: Date | null;
}): ContractRateFields {
  return {
    currency: c.currency,
    eurRate: Number(c.eurRate),
    rateSource: c.rateSource,
    rateDate: c.rateDate,
    manualEurTotal: null,
  };
}
