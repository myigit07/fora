import {
  parsePhoneNumberFromString as parseWithMetadata,
  type CountryCode,
  type MetadataJson,
} from "libphonenumber-js/core";
import minMetadata from "libphonenumber-js/metadata.min.json";

// Telefon GÖSTERİMİ + rakam bazlı arama — istemci ve sunucuda kullanılır (hafif
// "min" metadata). Kayıt doğrulaması ayrı: `phone-validation.ts` (sunucu, "max").
//
// Telefonlar yalnız bilgi amaçlıdır (ekranda gösterilir, sözleşmelere yazılır);
// hiçbir eşleştirme/arama anahtarı değildir. WhatsApp yetkili numaraları
// (WhatsAppAuthorization.phoneNumber) bu kurala TABİ DEĞİLDİR — dokunulmaz.

/**
 * Metadata JSON'u bazı çalıştırıcılarda (tsx ile çalışan betik testleri)
 * `{ default }` içinde sarılı gelir; iki şekli de kabul et.
 */
export function unwrapPhoneMetadata(metadata: unknown): MetadataJson {
  return ((metadata as { default?: MetadataJson }).default ?? metadata) as MetadataJson;
}

const MIN_METADATA = unwrapPhoneMetadata(minMetadata);

function parsePhone(text: string, defaultCountry?: CountryCode) {
  return defaultCountry
    ? parseWithMetadata(text, defaultCountry, MIN_METADATA)
    : parseWithMetadata(text, MIN_METADATA);
}

/** Ülke koduyla başlıyor mu ("+90…" ya da "0090…"). */
export function hasCountryCode(value: string): boolean {
  const v = value.trim();
  return v.startsWith("+") || v.startsWith("00");
}

function parseForDisplay(value: string) {
  const v = value.trim();
  if (hasCountryCode(v)) return parsePhone(v.replace(/^00/, "+"));
  // Ülke kodu yok → Türkiye numarası varsayılır (acente kuralı; eski kayıtlar).
  return parsePhone(v, "TR");
}

/**
 * Ekranda / PDF'te / Word'de gösterilecek biçim. Ülke kodlu numara uluslararası
 * ("+90 532 123 45 67"), kodsuz numara TR ulusal ("0532 123 45 67") biçimde.
 * Ayrıştırılamayan (eski, serbest metin) değer olduğu gibi döner — veri asla
 * değiştirilmez, yalnız gösterim biçimlenir.
 */
export function formatPhoneForDisplay(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const parsed = parseForDisplay(v);
  // Yalnız geçerli numara biçimlenir; geçersiz/eksik eski değer bozulmasın diye
  // (ör. "0111 111 11 11" → "1111111111" olmasın) olduğu gibi gösterilir.
  if (!parsed || !parsed.isValid()) return v;
  return hasCountryCode(v) ? parsed.formatInternational() : parsed.formatNational();
}

function digitsOf(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Rakam bazlı arama anahtarları: ham rakamlar + (ayrıştırılabiliyorsa) ülke
 * kodlu, ulusal ve başında 0 olan ulusal biçimlerin rakamları. Böylece
 * "5321234567", "05321234567" ve "905321234567" aynı numarayı bulur.
 */
export function phoneSearchDigits(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const keys = new Set([digitsOf(v)]);
  const parsed = parseForDisplay(v);
  if (parsed) {
    keys.add(`${parsed.countryCallingCode}${parsed.nationalNumber}`);
    keys.add(parsed.nationalNumber);
    keys.add(`0${parsed.nationalNumber}`);
  }
  return [...keys].filter(Boolean).join(" ");
}

/**
 * Arama metni bir telefonla eşleşiyor mu (yalnız rakamlar karşılaştırılır;
 * boşluk/tire/parantez önemsiz). En az 3 rakam yoksa eşleşme sayılmaz.
 */
export function phoneMatchesQuery(value: string | null | undefined, query: string): boolean {
  const q = digitsOf(query);
  if (q.length < 3) return false;
  return phoneSearchDigits(value).includes(q);
}
