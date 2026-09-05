-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_sales" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "apartment_id" TEXT NOT NULL,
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
    CONSTRAINT "sales_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_sales_rep_id_fkey" FOREIGN KEY ("sales_rep_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_sales_manager_id_fkey" FOREIGN KEY ("sales_manager_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_company_authority_id_fkey" FOREIGN KEY ("company_authority_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_sales" ("agency_rep_name", "agent_commission_discount_eur", "agent_id", "apartment_features", "apartment_id", "base_price_eur", "commission_amount_eur", "commission_rate", "commission_source", "company_authority_id", "company_discount_eur", "company_id", "contract_date", "contract_id", "created_at", "created_by", "delivery_delay_penalty_eur", "extra_works_amount_eur", "id", "list_price_eur", "masraf_kim_oder", "notes", "project_id", "sale_price_eur", "sales_channel", "sales_manager_id", "sales_rep_id", "status") SELECT "agency_rep_name", "agent_commission_discount_eur", "agent_id", "apartment_features", "apartment_id", "base_price_eur", "commission_amount_eur", "commission_rate", "commission_source", "company_authority_id", "company_discount_eur", "company_id", "contract_date", "contract_id", "created_at", "created_by", "delivery_delay_penalty_eur", "extra_works_amount_eur", "id", "list_price_eur", "masraf_kim_oder", "notes", "project_id", "sale_price_eur", "sales_channel", "sales_manager_id", "sales_rep_id", "status" FROM "sales";
DROP TABLE "sales";
ALTER TABLE "new_sales" RENAME TO "sales";
CREATE INDEX "sales_contract_id_idx" ON "sales"("contract_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

