-- Sözleşme dili (TR / TR-RU / TR-EN): yalnız EKLEME. Kolon silme/değiştirme YOK.
-- Mevcut şablonların hepsi Türkçe-Rusça → contract_templates.language varsayılanı
-- TR_RU ile mevcut satırlara otomatik uygulanır (veri kaybı yok). Tekillik kuralı
-- ("firma + tip + dil başına 1 aktif") kodda korunur; index dil boyutuyla yenilenir
-- (index yeniden oluşturma — kolon/veri silinmez).

-- CreateEnum
CREATE TYPE "ContractLanguage" AS ENUM ('TR', 'TR_RU', 'TR_EN');

-- Katalogların İngilizce adı ({esya_adi_en} / {ozellik_adi_en})
ALTER TABLE "apartment_feature_options" ADD COLUMN "name_en" TEXT;
ALTER TABLE "site_feature_options" ADD COLUMN "name_en" TEXT;
ALTER TABLE "store_feature_options" ADD COLUMN "name_en" TEXT;

-- Şablon dili (mevcut satırlar TR_RU)
ALTER TABLE "contract_templates" ADD COLUMN "language" "ContractLanguage" NOT NULL DEFAULT 'TR_RU';

-- Üretilen sözleşmenin dili (geçmiş kayıtlar null kalır)
ALTER TABLE "generated_contracts" ADD COLUMN "language" "ContractLanguage";

-- Index: firma + tip + dil + aktif
DROP INDEX "contract_templates_company_id_type_is_active_idx";
CREATE INDEX "contract_templates_company_id_type_language_is_active_idx" ON "contract_templates"("company_id", "type", "language", "is_active");
