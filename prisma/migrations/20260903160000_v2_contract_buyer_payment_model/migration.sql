
-- DropIndex
DROP INDEX "contract_payment_entries_contract_id_idx";

-- AlterTable
ALTER TABLE "contract_customers" ADD COLUMN "ownership_percent" DECIMAL;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "contract_payment_entries";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collections" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "collection_date" DATETIME NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "original_amount" DECIMAL NOT NULL,
    "original_currency" TEXT NOT NULL,
    "exchange_rate_type" TEXT NOT NULL,
    "exchange_rate" DECIMAL,
    "payment_method" TEXT NOT NULL,
    "notes" TEXT,
    CONSTRAINT "collections_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collections_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_collections" ("amount_eur", "collection_date", "exchange_rate", "exchange_rate_type", "id", "notes", "original_amount", "original_currency", "payment_method", "sale_id") SELECT "amount_eur", "collection_date", "exchange_rate", "exchange_rate_type", "id", "notes", "original_amount", "original_currency", "payment_method", "sale_id" FROM "collections";
DROP TABLE "collections";
ALTER TABLE "new_collections" RENAME TO "collections";
CREATE INDEX "collections_sale_id_idx" ON "collections"("sale_id");
CREATE INDEX "collections_contract_id_idx" ON "collections"("contract_id");
CREATE TABLE "new_generated_contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT,
    "customer_id" TEXT,
    "contract_id" TEXT,
    "template_id" TEXT,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "generated_by_name" TEXT NOT NULL,
    "generated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "generated_contracts_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "contract_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_generated_contracts" ("customer_id", "file_key", "file_name", "generated_at", "generated_by_name", "id", "sale_id", "template_id") SELECT "customer_id", "file_key", "file_name", "generated_at", "generated_by_name", "id", "sale_id", "template_id" FROM "generated_contracts";
DROP TABLE "generated_contracts";
ALTER TABLE "new_generated_contracts" RENAME TO "generated_contracts";
CREATE INDEX "generated_contracts_sale_id_generated_at_idx" ON "generated_contracts"("sale_id", "generated_at");
CREATE INDEX "generated_contracts_customer_id_generated_at_idx" ON "generated_contracts"("customer_id", "generated_at");
CREATE INDEX "generated_contracts_contract_id_generated_at_idx" ON "generated_contracts"("contract_id", "generated_at");
CREATE TABLE "new_installments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "installment_no" INTEGER NOT NULL,
    "due_date" DATETIME NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    CONSTRAINT "installments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "installments_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_installments" ("amount_eur", "due_date", "id", "installment_no", "sale_id") SELECT "amount_eur", "due_date", "id", "installment_no", "sale_id" FROM "installments";
DROP TABLE "installments";
ALTER TABLE "new_installments" RENAME TO "installments";
CREATE INDEX "installments_sale_id_idx" ON "installments"("sale_id");
CREATE INDEX "installments_contract_id_idx" ON "installments"("contract_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

