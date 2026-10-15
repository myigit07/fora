// Alıcı mülkiyet payı (ContractCustomer.ownershipPercent) — TEK kaynak (saf, DB'siz;
// istemci + sunucu). Pay yalnız bilgi amaçlıdır (hiçbir finansal hesaba girmez),
// ama girilirken eşit bölüşümle ön-doldurulur ve 2+ alıcıda toplam tam 100 olmalıdır.
// Karşılaştırmalar kuruş gibi tam sayı YÜZDEBİRLİK (0,01) birimde yapılır — float
// hatası olmaz. Tek alıcı = 100 (giriş yok).

const TOTAL_HUNDREDTHS = 100_00;

function toHundredths(pct: number): number {
  return Math.round(pct * 100);
}

/**
 * Eşit bölüşüm, en fazla iki ondalık; kalan SON alıcıya gider (toplam tam 100):
 * 2 → 50 / 50, 3 → 33,33 / 33,33 / 33,34, 7 → 14,28 × 6 + 14,32.
 */
export function equalOwnershipSplit(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(TOTAL_HUNDREDTHS / count);
  return Array.from({ length: count }, (_, i) =>
    i === count - 1 ? (TOTAL_HUNDREDTHS - base * (count - 1)) / 100 : base / 100
  );
}

/** Paylar şu anki alıcı sayısının eşit bölüşümüyle aynı mı (ya da hepsi boş mu)? */
export function isEqualSplitOrEmpty(shares: readonly (number | null | undefined)[]): boolean {
  if (shares.every((s) => s == null)) return true;
  const eq = equalOwnershipSplit(shares.length);
  return shares.every((s, i) => s != null && toHundredths(s) === toHundredths(eq[i]));
}

/**
 * Alıcı eklenip/çıkarıldığında yeni pay listesi: önceki paylar otomatik (eşit ya da
 * boş) idiyse yeni sayıya göre YENİDEN eşit bölünür; kullanıcı elle değiştirdiyse
 * değerleri korunur (yeni alıcı boş başlar → zorunlu kontrolü doldurtur).
 * `prevShares` = değişiklikten ÖNCEKİ paylar; `next` = yeni alıcı listesinin sırası
 * ile eski indeksleri (yeni alıcı için -1).
 */
export function redistributeOwnership(
  prevShares: readonly (number | null | undefined)[],
  nextFromPrevIndex: readonly number[]
): (number | undefined)[] {
  const n = nextFromPrevIndex.length;
  if (n <= 1) return nextFromPrevIndex.map(() => 100);
  if (isEqualSplitOrEmpty(prevShares)) return equalOwnershipSplit(n);
  return nextFromPrevIndex.map((pi) => (pi >= 0 ? prevShares[pi] ?? undefined : undefined));
}

function fmt(hundredths: number): string {
  return (hundredths / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

/**
 * 2+ alıcıda kural: her alıcının payı girilmiş, 0 < pay ≤ 100, en fazla iki
 * ondalık ve toplam tam 100. Hata yoksa null, varsa Türkçe mesaj. Tek alıcı
 * her zaman geçerlidir (pay 100 sayılır).
 */
export function ownershipSharesError(shares: readonly (number | null | undefined)[]): string | null {
  if (shares.length < 2) return null;
  let total = 0;
  for (const s of shares) {
    if (s == null || !Number.isFinite(s)) return "Her alıcı için mülkiyet payı girilmelidir.";
    if (s <= 0 || s > 100) return "Mülkiyet payı %0'dan büyük ve en fazla %100 olmalıdır.";
    if (Math.abs(s * 100 - Math.round(s * 100)) > 1e-6) {
      return "Mülkiyet payı en fazla iki ondalık olabilir.";
    }
    total += toHundredths(s);
  }
  if (total !== TOTAL_HUNDREDTHS) {
    return `Alıcıların mülkiyet payları toplamı %100 olmalıdır (şu an %${fmt(total)}).`;
  }
  return null;
}

/** Kaydedilecek paylar: tek alıcı → 100; 2+ alıcı → girilen (doğrulanmış) değerler. */
export function ownershipSharesForWrite(shares: readonly (number | null | undefined)[]): number[] {
  if (shares.length === 1) return [100];
  return shares.map((s) => toHundredths(s as number) / 100);
}
