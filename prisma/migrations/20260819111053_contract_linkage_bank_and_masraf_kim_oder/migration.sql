-- AlterTable
ALTER TABLE "sales" ADD COLUMN "masraf_kim_oder" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_company_bank_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bank_name_branch" TEXT,
    "bank_name" TEXT,
    "branch_name" TEXT,
    "account_name" TEXT,
    "bank_address" TEXT,
    "iban" TEXT NOT NULL,
    "swift" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_bank_accounts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_company_bank_accounts" ("bank_name_branch", "company_id", "created_at", "currency", "iban", "id", "sort_order", "swift") SELECT "bank_name_branch", "company_id", "created_at", "currency", "iban", "id", "sort_order", "swift" FROM "company_bank_accounts";
DROP TABLE "company_bank_accounts";
ALTER TABLE "new_company_bank_accounts" RENAME TO "company_bank_accounts";
CREATE INDEX "company_bank_accounts_company_id_idx" ON "company_bank_accounts"("company_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
