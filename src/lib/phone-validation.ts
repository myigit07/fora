import { parsePhoneNumberFromString as parseWithMetadata } from "libphonenumber-js/core";
import maxMetadata from "libphonenumber-js/metadata.max.json";
import { hasCountryCode, unwrapPhoneMetadata } from "./phone";

const MAX_METADATA = unwrapPhoneMetadata(maxMetadata);

// Telefon KAYIT kuralları (sunucu tarafı; tam "max" metadata ile gerçek
// geçerlilik kontrolü — isValid). Gösterim/arama: `phone.ts`.
//
// - COUNTRY_CODE_REQUIRED (Müşteri, Firma Kartı): boş bırakılabilir; girilirse
//   ülke kodu zorunlu, uluslararası biçimde saklanır ("+90 532 123 45 67").
// - TR_DEFAULT (Acente): ülke kodu zorunlu değil; kodsuz numara Türkiye
//   numarası VARSAYILIR ve ulusal biçimde saklanır ("0532 123 45 67"); kodlu
//   numara uluslararası biçimde saklanır.
// Kayıtlı bir değer DEĞİŞTİRİLMEDEN geri gelirse doğrulanmaz, aynen korunur
// (eski serbest metin kayıtlar kartın başka alanı düzenlenirken engel olmaz).

export type PhoneRule = "COUNTRY_CODE_REQUIRED" | "TR_DEFAULT";

export type PhoneWriteResult = { ok: true; value: string | null } | { ok: false; error: string };

const EXAMPLE: Record<PhoneRule, string> = {
  COUNTRY_CODE_REQUIRED: "+90 532 123 45 67",
  TR_DEFAULT: "0532 123 45 67",
};

/**
 * Yeni girilen telefonu doğrular ve saklanacak biçime çevirir. Boş → null.
 * `context` hata mesajının önüne eklenir (ör. birden çok numarada hangisi).
 */
export function normalizePhoneInput(
  input: string | null | undefined,
  rule: PhoneRule,
  context?: string
): PhoneWriteResult {
  const v = (input ?? "").trim();
  if (!v) return { ok: true, value: null };
  const prefix = context ? `${context}: ` : "";

  const withCode = hasCountryCode(v);
  if (rule === "COUNTRY_CODE_REQUIRED" && !withCode) {
    return {
      ok: false,
      error: `${prefix}Telefon numarası ülke koduyla girilmelidir (ör. ${EXAMPLE[rule]}).`,
    };
  }

  const parsed = withCode
    ? parseWithMetadata(v.replace(/^00/, "+"), MAX_METADATA)
    : parseWithMetadata(v, "TR", MAX_METADATA);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      error: `${prefix}Geçerli bir telefon numarası girin (ör. ${EXAMPLE[rule]}).`,
    };
  }
  return { ok: true, value: withCode ? parsed.formatInternational() : parsed.formatNational() };
}

/**
 * Güncellemede: değer kayıtlı olanla aynıysa (baş/son boşluk hariç) doğrulama
 * yapılmadan kayıtlı değer korunur; değiştiyse `normalizePhoneInput`.
 */
export function resolvePhoneForWrite(
  input: string | null | undefined,
  existing: string | null | undefined,
  rule: PhoneRule,
  context?: string
): PhoneWriteResult {
  const v = (input ?? "").trim();
  const prev = (existing ?? "").trim();
  if (v === prev) return { ok: true, value: prev ? (existing ?? null) : null };
  return normalizePhoneInput(v, rule, context);
}
