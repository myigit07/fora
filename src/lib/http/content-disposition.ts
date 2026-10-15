// Content-Disposition başlığı — TEK kaynak (tüm indirme rotaları).
//
// HTTP başlık değerleri yalnız 0–255 bayt taşıyabilir; "Yiğit Suites" gibi bir
// adı doğrudan `filename="…"` içine yazmak (ğ = U+011F) Node'da
// "Cannot convert argument to a ByteString" → HTTP 500 veriyordu. Burada:
//   - `filename="…"`: ASCII yedek ad (Türkçe harfler sadeleştirilir: ğ→g, ş→s,
//     ı→i, İ→I …; kalan ASCII dışı / tırnak / ters bölü → "-"),
//   - ad ASCII değilse ek olarak `filename*=UTF-8''…` (RFC 5987/6266) — tarayıcı
//     gerçek adı ("daire-listesi-Yiğit Suites.pdf") bundan alır.
// Tamamen ASCII bir ad için çıktı eskisiyle BİREBİR aynıdır (davranış değişmez).
// Test: `npm run test:content-disposition`.

const TR_ASCII: Record<string, string> = {
  ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U",
};

/** Başlığa güvenle yazılabilir ASCII yedek dosya adı. */
export function asciiFallbackFilename(filename: string): string {
  return filename
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => TR_ASCII[ch])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // birleşik aksan işaretleri (é → e)
    .replace(/[^\x20-\x7e]|["\\]/g, "-");
}

// RFC 5987 attr-char dışındaki her şey yüzde-kodlanır (encodeURIComponent
// ' ( ) * karakterlerini bırakır; onlar da kodlanmalı).
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** `attachment; filename="…"` (+ gerekirse `filename*=UTF-8''…`). */
export function contentDisposition(
  filename: string,
  disposition: "attachment" | "inline" = "attachment"
): string {
  const fallback = asciiFallbackFilename(filename);
  const header = `${disposition}; filename="${fallback}"`;
  if (fallback === filename) return header;
  return `${header}; filename*=UTF-8''${encodeRfc5987(filename)}`;
}
