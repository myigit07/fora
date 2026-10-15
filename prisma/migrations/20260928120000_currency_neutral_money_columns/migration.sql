-- Çoklu para birimi (Faz 2, commit 2): para-birimi-nötr kolon adları.
-- YALNIZ yeniden adlandırma — veri, tip ve değerler aynen korunur (RENAME COLUMN
-- Postgres'te yalnız metadata değişikliğidir). Bu kolonlar artık EUR değil,
-- SÖZLEŞME para birimindeki tutarı tutar (bkz. CLAUDE.md "Çoklu para birimi
-- kuralları"). Collection.amount_eur BİLEREK değişmez: gerçek EUR karşılığıdır.
-- CommissionPayment / ExtraWorksCollection'daki amount_eur → contract_amount
-- (borçtan düşen, sözleşme birimindeki tutar); gerçek EUR alanı ayrı bir eklemeli
-- migration'da gelir (aynı ad tek adımda iki anlamda kullanılmaz).

ALTER TABLE "apartments" RENAME COLUMN "list_price_eur" TO "list_price";

ALTER TABLE "sales" RENAME COLUMN "list_price_gross_eur" TO "list_price_gross";
ALTER TABLE "sales" RENAME COLUMN "list_price_net_eur" TO "list_price_net";
ALTER TABLE "sales" RENAME COLUMN "sale_price_eur" TO "sale_price";
ALTER TABLE "sales" RENAME COLUMN "commission_amount_eur" TO "commission_amount";
ALTER TABLE "sales" RENAME COLUMN "extra_works_amount_eur" TO "extra_works_amount";
ALTER TABLE "sales" RENAME COLUMN "delivery_delay_penalty_eur" TO "delivery_delay_penalty";

ALTER TABLE "contracts" RENAME COLUMN "negotiated_commission_total_eur" TO "negotiated_commission_total";

ALTER TABLE "installments" RENAME COLUMN "amount_eur" TO "amount";
ALTER TABLE "sale_expense_items" RENAME COLUMN "amount_eur" TO "amount";

ALTER TABLE "commission_payments" RENAME COLUMN "amount_eur" TO "contract_amount";
ALTER TABLE "extra_works_collections" RENAME COLUMN "amount_eur" TO "contract_amount";
