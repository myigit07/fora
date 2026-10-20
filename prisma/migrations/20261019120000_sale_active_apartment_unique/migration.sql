-- One AKTIF sale per apartment (closes the double-sale race; app-side check:
-- src/lib/contract/apartment-availability.ts). İPTAL rows are not constrained.
-- Down (manual rollback): DROP INDEX IF EXISTS "sales_apartment_id_active_key";

-- CreateIndex
CREATE UNIQUE INDEX "sales_apartment_id_active_key" ON "sales"("apartment_id") WHERE ("status" = 'AKTIF');
