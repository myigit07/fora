-- CreateTable
CREATE TABLE "contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "contract_number" TEXT NOT NULL,
    "contract_date" DATETIME NOT NULL,
    "payment_entry_mode" TEXT NOT NULL DEFAULT 'DAIRE_BAZLI',
    "negotiated_commission_total_eur" DECIMAL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contracts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "contract_customers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contract_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contract_customers_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contract_customers_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "contract_payment_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contract_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entry_date" DATETIME NOT NULL,
    "total_amount_eur" DECIMAL NOT NULL,
    "original_amount" DECIMAL,
    "original_currency" TEXT,
    "exchange_rate_type" TEXT,
    "exchange_rate" DECIMAL,
    "payment_method" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contract_payment_entries_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "contract_counters" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL DEFAULT 0,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "contract_counters_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collections" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "collection_date" DATETIME NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "original_amount" DECIMAL NOT NULL,
    "original_currency" TEXT NOT NULL,
    "exchange_rate_type" TEXT NOT NULL,
    "exchange_rate" DECIMAL,
    "payment_method" TEXT NOT NULL,
    "notes" TEXT,
    "contract_entry_id" TEXT,
    CONSTRAINT "collections_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collections_contract_entry_id_fkey" FOREIGN KEY ("contract_entry_id") REFERENCES "contract_payment_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_collections" ("amount_eur", "collection_date", "exchange_rate", "exchange_rate_type", "id", "notes", "original_amount", "original_currency", "payment_method", "sale_id") SELECT "amount_eur", "collection_date", "exchange_rate", "exchange_rate_type", "id", "notes", "original_amount", "original_currency", "payment_method", "sale_id" FROM "collections";
DROP TABLE "collections";
ALTER TABLE "new_collections" RENAME TO "collections";
CREATE INDEX "collections_contract_entry_id_idx" ON "collections"("contract_entry_id");
CREATE TABLE "new_installments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "installment_no" INTEGER NOT NULL,
    "due_date" DATETIME NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "contract_entry_id" TEXT,
    CONSTRAINT "installments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "installments_contract_entry_id_fkey" FOREIGN KEY ("contract_entry_id") REFERENCES "contract_payment_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_installments" ("amount_eur", "due_date", "id", "installment_no", "sale_id") SELECT "amount_eur", "due_date", "id", "installment_no", "sale_id" FROM "installments";
DROP TABLE "installments";
ALTER TABLE "new_installments" RENAME TO "installments";
CREATE INDEX "installments_contract_entry_id_idx" ON "installments"("contract_entry_id");
CREATE TABLE "new_sale_expense_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "expense_item" TEXT NOT NULL,
    "payer" TEXT NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sale_expense_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "sale_expense_items_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_sale_expense_items" ("amount_eur", "created_at", "expense_item", "id", "payer", "sale_id", "sort_order") SELECT "amount_eur", "created_at", "expense_item", "id", "payer", "sale_id", "sort_order" FROM "sale_expense_items";
DROP TABLE "sale_expense_items";
ALTER TABLE "new_sale_expense_items" RENAME TO "sale_expense_items";
CREATE INDEX "sale_expense_items_sale_id_idx" ON "sale_expense_items"("sale_id");
CREATE INDEX "sale_expense_items_contract_id_idx" ON "sale_expense_items"("contract_id");
CREATE TABLE "new_sales" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "apartment_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "sales_rep_id" TEXT,
    "sales_manager_id" TEXT,
    "company_authority_id" TEXT,
    "contract_id" TEXT,
    "contract_date" DATETIME NOT NULL,
    "list_price_eur" DECIMAL NOT NULL,
    "company_discount_eur" DECIMAL NOT NULL DEFAULT 0,
    "agent_commission_discount_eur" DECIMAL NOT NULL DEFAULT 0,
    "sale_price_eur" DECIMAL NOT NULL,
    "commission_rate" DECIMAL NOT NULL DEFAULT 0.15,
    "commission_amount_eur" DECIMAL NOT NULL,
    "base_price_eur" DECIMAL NOT NULL,
    "extra_works_amount_eur" DECIMAL NOT NULL DEFAULT 0,
    "commission_source" TEXT NOT NULL DEFAULT 'COMPUTED',
    "sales_channel" TEXT,
    "agency_rep_name" TEXT,
    "delivery_delay_penalty_eur" DECIMAL,
    "masraf_kim_oder" TEXT,
    "apartment_features" JSONB,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    CONSTRAINT "sales_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sales_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sales_apartment_id_fkey" FOREIGN KEY ("apartment_id") REFERENCES "apartments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sales_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_sales_rep_id_fkey" FOREIGN KEY ("sales_rep_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_sales_manager_id_fkey" FOREIGN KEY ("sales_manager_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_company_authority_id_fkey" FOREIGN KEY ("company_authority_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_sales" ("agency_rep_name", "agent_commission_discount_eur", "agent_id", "apartment_features", "apartment_id", "base_price_eur", "commission_amount_eur", "commission_rate", "company_authority_id", "company_discount_eur", "company_id", "contract_date", "created_at", "created_by", "customer_id", "delivery_delay_penalty_eur", "extra_works_amount_eur", "id", "list_price_eur", "masraf_kim_oder", "notes", "project_id", "sale_price_eur", "sales_channel", "sales_manager_id", "sales_rep_id", "status") SELECT "agency_rep_name", "agent_commission_discount_eur", "agent_id", "apartment_features", "apartment_id", "base_price_eur", "commission_amount_eur", "commission_rate", "company_authority_id", "company_discount_eur", "company_id", "contract_date", "created_at", "created_by", "customer_id", "delivery_delay_penalty_eur", "extra_works_amount_eur", "id", "list_price_eur", "masraf_kim_oder", "notes", "project_id", "sale_price_eur", "sales_channel", "sales_manager_id", "sales_rep_id", "status" FROM "sales";
DROP TABLE "sales";
ALTER TABLE "new_sales" RENAME TO "sales";
CREATE INDEX "sales_contract_id_idx" ON "sales"("contract_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "contracts_company_id_idx" ON "contracts"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_company_id_contract_number_key" ON "contracts"("company_id", "contract_number");

-- CreateIndex
CREATE INDEX "contract_customers_customer_id_idx" ON "contract_customers"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_customers_contract_id_customer_id_key" ON "contract_customers"("contract_id", "customer_id");

-- CreateIndex
CREATE INDEX "contract_payment_entries_contract_id_idx" ON "contract_payment_entries"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_counters_company_id_year_key" ON "contract_counters"("company_id", "year");
