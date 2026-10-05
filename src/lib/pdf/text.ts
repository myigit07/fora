// PDF metin yardımcıları — tek kaynak.
//
// Başlıkları BÜYÜK HARF yapmak için react-pdf'in `textTransform: "uppercase"`
// stilini KULLANMAYIN: yerel ayarsız `toUpperCase()` çağırır ve "i" → "I" olur
// ("Fiyat Bilgileri" → "FIYAT BILGILERI"). Bunun yerine metni trUp() ile çevirin.
// Test: `npm run test:pdf-text`.

/** Türkçe kurallarla büyük harf: i → İ, ı → I. */
export function trUp(s: string): string {
  return s.toLocaleUpperCase("tr-TR");
}
