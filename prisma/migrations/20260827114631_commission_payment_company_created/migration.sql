-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_commission_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "company_id" TEXT,
    "payment_date" DATETIME NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "payment_method" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "commission_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "commission_payments_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "commission_payments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_commission_payments" ("agent_id", "amount_eur", "id", "notes", "payment_date", "payment_method", "sale_id") SELECT "agent_id", "amount_eur", "id", "notes", "payment_date", "payment_method", "sale_id" FROM "commission_payments";
DROP TABLE "commission_payments";
ALTER TABLE "new_commission_payments" RENAME TO "commission_payments";
CREATE INDEX "commission_payments_company_id_idx" ON "commission_payments"("company_id");
-- Backfill company_id from the related sale for pre-existing rows.
UPDATE "commission_payments"
SET "company_id" = (
    SELECT "sales"."company_id" FROM "sales" WHERE "sales"."id" = "commission_payments"."sale_id"
)
WHERE "company_id" IS NULL;
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
