-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "contract_number" TEXT NOT NULL,
    "contract_date" DATETIME NOT NULL,
    "payment_entry_mode" TEXT NOT NULL DEFAULT 'DAIRE_BAZLI',
    "negotiated_commission_total_eur" DECIMAL,
    "cancelled_at" DATETIME,
    "cancelled_by_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contracts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contracts_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_contracts" ("company_id", "contract_date", "contract_number", "created_at", "id", "negotiated_commission_total_eur", "payment_entry_mode") SELECT "company_id", "contract_date", "contract_number", "created_at", "id", "negotiated_commission_total_eur", "payment_entry_mode" FROM "contracts";
DROP TABLE "contracts";
ALTER TABLE "new_contracts" RENAME TO "contracts";
CREATE INDEX "contracts_company_id_idx" ON "contracts"("company_id");
CREATE UNIQUE INDEX "contracts_company_id_contract_number_key" ON "contracts"("company_id", "contract_number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
