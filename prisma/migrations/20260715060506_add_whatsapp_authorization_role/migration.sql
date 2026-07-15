-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_whatsapp_authorizations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'FINANS',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_authorizations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_whatsapp_authorizations" ("company_id", "created_at", "id", "phone_number") SELECT "company_id", "created_at", "id", "phone_number" FROM "whatsapp_authorizations";
DROP TABLE "whatsapp_authorizations";
ALTER TABLE "new_whatsapp_authorizations" RENAME TO "whatsapp_authorizations";
CREATE UNIQUE INDEX "whatsapp_authorizations_phone_number_key" ON "whatsapp_authorizations"("phone_number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
