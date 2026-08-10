-- AlterTable: add Firma Kartı (Company Card) fields to companies. All nullable so
-- pre-existing rows are untouched. contact_phones / contact_emails are JSON arrays
-- of plain strings (mirroring projects.site_features).
ALTER TABLE "companies" ADD COLUMN "address" TEXT;
ALTER TABLE "companies" ADD COLUMN "contact_phones" JSONB;
ALTER TABLE "companies" ADD COLUMN "contact_emails" JSONB;

-- CreateTable: join table for a company's "Satış yetkilisi" users (many-to-many)
CREATE TABLE "company_sales_contacts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_sales_contacts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "company_sales_contacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "company_sales_contacts_company_id_user_id_key" ON "company_sales_contacts"("company_id", "user_id");

-- CreateTable: repeatable, structured bank-account records for the Firma Kartı
CREATE TABLE "company_bank_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bank_name_branch" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "swift" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_bank_accounts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "company_bank_accounts_company_id_idx" ON "company_bank_accounts"("company_id");

-- CreateTable: global currency-option catalog (mirrors facade_options)
CREATE TABLE "currency_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "currency_options_name_key" ON "currency_options"("name");

-- Seed common default currencies (idempotent by unique name; ordered by
-- sort_order). Managed thereafter from /admin — never deleted, only deactivated.
INSERT INTO "currency_options" ("id", "name", "sort_order") VALUES
  (lower(hex(randomblob(16))), 'TRY', 0),
  (lower(hex(randomblob(16))), 'USD', 1),
  (lower(hex(randomblob(16))), 'EUR', 2),
  (lower(hex(randomblob(16))), 'GBP', 3),
  (lower(hex(randomblob(16))), 'RUB', 4);
