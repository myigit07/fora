/*
  Warnings:

  - You are about to drop the column `authorized_person` on the `agents` table. All the data in the column will be lost.
  - You are about to drop the column `owner` on the `agents` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_agents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "firm_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "tax_no" TEXT,
    "signature_circular_key" TEXT,
    "legal_address" TEXT,
    "collection_authorized_person" TEXT,
    "commission_rate_note" TEXT,
    CONSTRAINT "agents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_agents" ("collection_authorized_person", "commission_rate_note", "company_id", "email", "firm_name", "id", "legal_address", "name", "phone", "signature_circular_key", "tax_no") SELECT "collection_authorized_person", "commission_rate_note", "company_id", "email", "firm_name", "id", "legal_address", "name", "phone", "signature_circular_key", "tax_no" FROM "agents";
DROP TABLE "agents";
ALTER TABLE "new_agents" RENAME TO "agents";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
