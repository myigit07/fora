// Sunucu loglarına (Railway, ABD) kişisel veri yazmamak için yardımcılar.
//
// Kural: console.* çağrılarına telefon numarası, e-posta, mesaj gövdesi veya ham
// hata nesnesi/mesajı verilmez. Prisma, Twilio ve AWS SDK hata mesajları sorgu
// parametrelerini, alıcı numarasını veya kayıt içeriğini taşıyabilir; bu yüzden
// hatadan yalnız `name` ve `code` loglanır.

/** "+905551234567" → "***567". Son 3 hane kalır; 3 haneden kısa girdi tamamen maskelenir. */
export function maskPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 3 ? `***${digits.slice(-3)}` : "***";
}

export type ErrorSummary = { name: string; code?: string | number };

/**
 * Hatanın log'a yazılabilir özeti: yalnız `name` ve (varsa) `code`
 * (Prisma "P2002", Twilio 21211, AWS "NoSuchKey"...). `message` BİLEREK dahil
 * edilmez.
 */
export function errorSummary(e: unknown): ErrorSummary {
  if (e && typeof e === "object") {
    const err = e as { name?: unknown; code?: unknown };
    const name = typeof err.name === "string" && err.name ? err.name : "Error";
    const code =
      typeof err.code === "string" || typeof err.code === "number" ? err.code : undefined;
    return code === undefined ? { name } : { name, code };
  }
  return { name: typeof e };
}
