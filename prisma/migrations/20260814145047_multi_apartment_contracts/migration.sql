-- CreateTable
CREATE TABLE "generated_contract_sales" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "generated_contract_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    CONSTRAINT "generated_contract_sales_generated_contract_id_fkey" FOREIGN KEY ("generated_contract_id") REFERENCES "generated_contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contract_sales_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_contract_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'TEKLI',
    "file_key" TEXT NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contract_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_contract_templates" ("company_id", "file_key", "id", "is_active", "original_file_name", "uploaded_at", "uploaded_by_name") SELECT "company_id", "file_key", "id", "is_active", "original_file_name", "uploaded_at", "uploaded_by_name" FROM "contract_templates";
DROP TABLE "contract_templates";
ALTER TABLE "new_contract_templates" RENAME TO "contract_templates";
CREATE INDEX "contract_templates_company_id_type_is_active_idx" ON "contract_templates"("company_id", "type", "is_active");
CREATE TABLE "new_generated_contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT,
    "customer_id" TEXT,
    "template_id" TEXT,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "generated_by_name" TEXT NOT NULL,
    "generated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "generated_contracts_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "contract_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_generated_contracts" ("file_key", "file_name", "generated_at", "generated_by_name", "id", "sale_id", "template_id") SELECT "file_key", "file_name", "generated_at", "generated_by_name", "id", "sale_id", "template_id" FROM "generated_contracts";
DROP TABLE "generated_contracts";
ALTER TABLE "new_generated_contracts" RENAME TO "generated_contracts";
CREATE INDEX "generated_contracts_sale_id_generated_at_idx" ON "generated_contracts"("sale_id", "generated_at");
CREATE INDEX "generated_contracts_customer_id_generated_at_idx" ON "generated_contracts"("customer_id", "generated_at");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "generated_contract_sales_sale_id_idx" ON "generated_contract_sales"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "generated_contract_sales_generated_contract_id_sale_id_key" ON "generated_contract_sales"("generated_contract_id", "sale_id");
