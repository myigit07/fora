-- Çoklu para birimi (Faz 2, commit 3): eklemeli alanlar + veri doldurma.
-- Kolon silme/değiştirme YOK. Mevcut veri gerçek değil ve tamamı EUR: her kayıt
-- EUR ve kur 1 ile doldurulur, böylece davranış birebir aynı kalır
-- (contractAmount = mevcut EUR tutarı). Bkz. CLAUDE.md "Çoklu para birimi kuralları".

-- ── Sözleşme: tek para birimi + kilitli kur ────────────────────────────────────
ALTER TABLE "contracts"
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'EUR',
  ADD COLUMN "eur_rate" DECIMAL(65,30) NOT NULL DEFAULT 1,
  ADD COLUMN "rate_source" "ExchangeRateType",
  ADD COLUMN "rate_date" DATE,
  ADD COLUMN "manual_eur_total" DECIMAL(65,30);

-- ── Daire: liste fiyatının para birimi ─────────────────────────────────────────
ALTER TABLE "apartments" ADD COLUMN "list_price_currency" TEXT NOT NULL DEFAULT 'EUR';

-- ── Tahsilat: sözleşme karşılığı + kurlar ──────────────────────────────────────
ALTER TABLE "collections"
  ADD COLUMN "contract_amount" DECIMAL(65,30),
  ADD COLUMN "contract_rate" DECIMAL(65,30),
  ADD COLUMN "rate_date" DATE;
-- Tüm sözleşmeler EUR: borçtan düşen tutar = mevcut EUR karşılığı; orijinal→
-- sözleşme kuru = orijinal→EUR kuru (EUR tahsilatta 1).
UPDATE "collections" SET
  "contract_amount" = "amount_eur",
  "contract_rate" = CASE WHEN "original_currency" = 'EUR' THEN 1 ELSE "exchange_rate" END;
ALTER TABLE "collections" ALTER COLUMN "contract_amount" SET NOT NULL;

-- ── Ek iş tahsilatı: aynı yapı ─────────────────────────────────────────────────
ALTER TABLE "extra_works_collections"
  ADD COLUMN "amount_eur" DECIMAL(65,30),
  ADD COLUMN "exchange_rate_type" "ExchangeRateType",
  ADD COLUMN "exchange_rate" DECIMAL(65,30),
  ADD COLUMN "contract_rate" DECIMAL(65,30),
  ADD COLUMN "rate_date" DATE;
-- Eski kayıtlarda EUR karşılığı kullanıcı tarafından girilmişti (kur tipi yoktu):
-- EUR dışı orijinaller MANUEL, kur = EUR / orijinal (türetilmiş).
UPDATE "extra_works_collections" SET
  "amount_eur" = "contract_amount",
  "exchange_rate_type" = CASE WHEN "original_currency" = 'EUR' THEN 'MERKEZ_BANKASI'::"ExchangeRateType" ELSE 'MANUEL'::"ExchangeRateType" END,
  "exchange_rate" = CASE
    WHEN "original_currency" = 'EUR' THEN 1
    WHEN "original_amount" > 0 THEN "contract_amount" / "original_amount"
    ELSE NULL END,
  "contract_rate" = CASE
    WHEN "original_currency" = 'EUR' THEN 1
    WHEN "original_amount" > 0 THEN "contract_amount" / "original_amount"
    ELSE NULL END;
ALTER TABLE "extra_works_collections"
  ALTER COLUMN "amount_eur" SET NOT NULL,
  ALTER COLUMN "exchange_rate_type" SET NOT NULL;

-- ── Komisyon ödemesi: aynı yapı ────────────────────────────────────────────────
ALTER TABLE "commission_payments"
  ADD COLUMN "amount_eur" DECIMAL(65,30),
  ADD COLUMN "original_amount" DECIMAL(65,30),
  ADD COLUMN "original_currency" TEXT,
  ADD COLUMN "exchange_rate_type" "ExchangeRateType",
  ADD COLUMN "exchange_rate" DECIMAL(65,30),
  ADD COLUMN "contract_rate" DECIMAL(65,30),
  ADD COLUMN "rate_date" DATE;
-- Eski komisyon ödemeleri yalnız EUR tutar taşıyordu.
UPDATE "commission_payments" SET
  "amount_eur" = "contract_amount",
  "original_amount" = "contract_amount",
  "original_currency" = 'EUR',
  "exchange_rate_type" = 'MERKEZ_BANKASI'::"ExchangeRateType",
  "exchange_rate" = 1,
  "contract_rate" = 1;
ALTER TABLE "commission_payments"
  ALTER COLUMN "amount_eur" SET NOT NULL,
  ALTER COLUMN "original_amount" SET NOT NULL,
  ALTER COLUMN "original_currency" SET NOT NULL,
  ALTER COLUMN "exchange_rate_type" SET NOT NULL;

-- ── TCMB kur önbelleği ─────────────────────────────────────────────────────────
CREATE TABLE "tcmb_rates" (
    "id" TEXT NOT NULL,
    "bulletin_date" DATE NOT NULL,
    "code" TEXT NOT NULL,
    "forex_buying" DECIMAL(65,30) NOT NULL,
    "unit" INTEGER NOT NULL DEFAULT 1,
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tcmb_rates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tcmb_rates_bulletin_date_code_key" ON "tcmb_rates"("bulletin_date", "code");
