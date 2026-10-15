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

// ── İki kutulu telefon girişi (PhoneInput) için saf yardımcılar ───────────────
// Ülke kodu kutusu ("+90" varsayılan) + numara kutusu (yalnız rakam, yazarken
// boşluklu). +90'da "XXX XXX XX XX" ve tam 10 rakam sınırı; diğer kodlarda ülke
// kodu dahil en fazla 15 rakam (E.164), 3'erli gruplar, son grup 4'e kadar.

export const DEFAULT_COUNTRY_CODE = "90";
const E164_MAX_DIGITS = 15;

/** Ülke kodu kutusu: yalnız rakam, en fazla 3. */
export function sanitizeCountryCode(raw: string): string {
  return digitsOf(raw).slice(0, 3);
}

/** Ülke koduna göre numara kutusunun en fazla rakam sayısı. */
export function maxNationalDigits(countryCode: string): number {
  if (countryCode === "90") return 10;
  return Math.max(1, E164_MAX_DIGITS - (countryCode.length || 1));
}

/** Numara rakamlarını (fazlası kesilerek) yazarken gösterilen biçime çevirir. */
export function formatNationalDigits(countryCode: string, raw: string): string {
  const d = digitsOf(raw).slice(0, maxNationalDigits(countryCode));
  if (countryCode === "90") {
    return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(" ");
  }
  // 3'erli gruplar; kalan 4 rakam ya da daha azsa son grupta birleşir.
  const groups: string[] = [];
  let rest = d;
  while (rest.length > 4) {
    groups.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  if (rest) groups.push(rest);
  return groups.join(" ");
}

/** İki kutudan saklanacak tek değeri üretir; numara boşsa "" (telefon yok). */
export function composePhone(countryCode: string, nationalRaw: string): string {
  const national = formatNationalDigits(countryCode, nationalRaw);
  if (!national) return "";
  return `+${countryCode} ${national}`;
}

/**
 * Kayıtlı değeri iki kutuya böler. Boş → "+90" + boş numara. Ayrıştırılamayan
 * (eski serbest metin) değer → null: kutular onu olduğu gibi gösterir ve
 * kullanıcı dokunmazsa aynen geri gönderilir (sunucu değişmeyeni doğrulamaz).
 */
export function splitPhoneForInput(
  value: string | null | undefined
): { countryCode: string; national: string } | null {
  const v = (value ?? "").trim();
  if (!v) return { countryCode: DEFAULT_COUNTRY_CODE, national: "" };
  const parsed = parseForDisplay(v);
  if (!parsed || !parsed.isPossible()) return null;
  return { countryCode: String(parsed.countryCallingCode), national: String(parsed.nationalNumber) };
}
