-- Satış fiyat/indirim/komisyon modeli: Satış Fiyatı + Komisyon artık MANUEL
-- girdi; Baz Fiyat, Brüt/Net İndirim ve komisyon oranı SAKLANMAZ (okunurken
-- src/lib/contract/pricing.ts'ten türetilir).

-- 1) CommissionSource: COMPUTED → MANUAL (enum değeri yerinde yeniden adlandırılır,
--    mevcut satırlar ve kolon varsayılanı otomatik olarak yeni adı gösterir).
ALTER TYPE "CommissionSource" RENAME VALUE 'COMPUTED' TO 'MANUAL';
ALTER TABLE "sales" ALTER COLUMN "commission_source" SET DEFAULT 'MANUAL';

-- 2) Liste Fiyatı → Liste Fiyatı (Brüt): yeniden adlandırma, değer korunur.
ALTER TABLE "sales" RENAME COLUMN "list_price_eur" TO "list_price_gross_eur";

-- 3) Yeni kaynak alanlar + manuel override bayrakları.
ALTER TABLE "sales"
  ADD COLUMN "list_price_gross_manual" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "list_price_net_eur" DECIMAL(65,30),
  ADD COLUMN "list_price_net_manual" BOOLEAN NOT NULL DEFAULT false;

-- Mevcut satırlar: Net = Brüt × 0,85 (otomatik, kuruşa yuvarlı).
UPDATE "sales" SET "list_price_net_eur" = ROUND("list_price_gross_eur" * 0.85, 2);
ALTER TABLE "sales" ALTER COLUMN "list_price_net_eur" SET NOT NULL;

-- Mevcut satırlar: Brüt, Daire Kartı fiyatından farklıysa (veya Daire Kartı'nda
-- fiyat yoksa) elle girilmiş sayılır.
UPDATE "sales" s
SET "list_price_gross_manual" = true
FROM "apartments" a
WHERE a."id" = s."apartment_id"
  AND (a."list_price_eur" IS NULL OR a."list_price_eur" <> s."list_price_gross_eur");

-- 4) Kaldırılan alanlar (artık ne okunuyor ne yazılıyor).
ALTER TABLE "sales"
  DROP COLUMN "company_discount_eur",
  DROP COLUMN "agent_commission_discount_eur",
  DROP COLUMN "commission_rate",
  DROP COLUMN "base_price_eur";
