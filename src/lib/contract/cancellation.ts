// Faz 5c — Sözleşme iptali ortak yardımcıları. İptal edilmiş (cancelledAt dolu)
// bir sözleşme SALT-OKUNUR (arşiv): içindeki tüm satışlar İPTAL, daireler MUSAIT
// ve sözleşme üzerinde hiçbir değişiklik (alıcı/daire/tahsilat/komisyon/masraf/
// sözleşme oluşturma/düzenleme) yapılamaz. Her mutasyon aksiyonu yazmadan önce bu
// kilidi SERVER-SIDE kontrol eder — UI'da butonu gizlemek tek başına yeterli
// değildir (bkz. ORTAK-bypass dersi). Plain modül (ne "use server" ne client).

export const CONTRACT_CANCELLED_ERROR =
  "Bu sözleşme iptal edilmiştir ve salt-okunurdur. İptal edilmiş bir sözleşme üzerinde değişiklik yapılamaz.";

// True if the contract is cancelled (archived / read-only). Accepts any object
// carrying the nullable cancelledAt column, or null/undefined (treated as active).
export function isContractCancelled(
  contract: { cancelledAt: Date | null } | null | undefined,
): boolean {
  return contract?.cancelledAt != null;
}
