# Kabul edilen riskler

Bilinçli olarak kabul edilmiş güvenlik riskleri. Her madde: ne, neden kabul edildi, karar tarihi
ve kararı değiştirecek durum. Yerinde güncellenir; risk kapanırsa madde silinir.

## D-7 — Rapor PDF'i istemcinin gönderdiği içerikle üretiliyor
- **Ne:** `POST /api/raporlar/export-pdf` (`reports.export`: YONETICI, FINANS) tablo/grafik
  içeriğini istemciden alır ve firmanın antetli kâğıdıyla (unvan + logo) PDF'e basar. Sunucu
  rakamları veritabanından yeniden hesaplamaz; yetkili bir kullanıcı istediği rakamlarla "resmî
  görünümlü" bir rapor PDF'i üretebilir.
- **Neden kabul edildi:** Aynı kullanıcı zaten Excel dışa aktarımını ya da indirdiği PDF'i elle
  değiştirebilir; sunucuda yeniden üretmek bunu anlamlı biçimde engellemez. Rota yalnız yetkili
  rollere açık, firma kapsamlı, boyut/işlem bütçeli (`REPORT_PDF_LIMITS`, `withPdfRenderSlot`) ve
  her üretim `EXPORT` / `REPORT` olarak audit'lenir (başlık + satır sayısı).
- **Karar tarihi:** 2026-10-20 (ürün sahibi).
- **Kararı değiştirecek durum:** Rapor PDF'inin firma dışına "doğrulanmış belge" olarak verilmesi
  (ör. banka/denetçi/müşteriye resmî ekstre), dijital imza/doğrulama kodu ihtiyacı, rapor
  erişiminin daha geniş bir role açılması ya da bu yolla üretilmiş yanıltıcı bir belge vakası.
  O durumda PDF, filtrelerden sunucuda yeniden hesaplanmalı (istemci yalnız filtre + grafik
  görüntüsü gönderir).
