// Dairenin GÖSTERİLEN durumu — tek kaynak (Daireler listesi, durum filtresi, Excel
// dışa aktarma, Daire Kartı, Daireler PDF'i). Saf; istemci ve sunucuda kullanılır.
//
// Aktif satış varsa daima "Satıldı"; yoksa saklanan REZERVE işareti "Rezerve",
// değilse "Müsait". Böylece stale SATILDI verisi asla yanlış "satıldı" göstermez,
// aktif satışı olan daire de saklanan alan ne olursa olsun "Satıldı" görünür.
// Test: `npm run test:apartment-status`.

export type ApartmentStatus = "MUSAIT" | "SATILDI" | "REZERVE";

export function deriveDisplayStatus(row: {
  status: ApartmentStatus;
  hasActiveSale: boolean;
}): ApartmentStatus {
  if (row.hasActiveSale) return "SATILDI";
  return row.status === "REZERVE" ? "REZERVE" : "MUSAIT";
}
