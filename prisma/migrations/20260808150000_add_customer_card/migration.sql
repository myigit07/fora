-- AlterTable: add Müşteri Kartı (Customer Card) fields to customers
ALTER TABLE "customers" ADD COLUMN "date_of_birth" DATETIME;
ALTER TABLE "customers" ADD COLUMN "passport_no" TEXT;
ALTER TABLE "customers" ADD COLUMN "passport_country" TEXT;
ALTER TABLE "customers" ADD COLUMN "address" TEXT;
ALTER TABLE "customers" ADD COLUMN "photo_key" TEXT;
ALTER TABLE "customers" ADD COLUMN "passport_pdf_key" TEXT;

-- CreateTable: append-only history of a customer's note
CREATE TABLE "customer_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customer_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,
    CONSTRAINT "customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customer_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "customer_notes_customer_id_created_at_idx" ON "customer_notes"("customer_id", "created_at");

-- Data migration: preserve any existing single-field customer note as the
-- initial (system-authored) history entry, then drop the legacy column so the
-- note history table becomes the single source of truth.
INSERT INTO "customer_notes" ("id", "customer_id", "content", "created_at", "created_by", "created_by_name")
SELECT lower(hex(randomblob(16))), "id", "notes", CURRENT_TIMESTAMP, NULL, 'Sistem'
FROM "customers"
WHERE "notes" IS NOT NULL AND trim("notes") <> '';

-- DropColumn
ALTER TABLE "customers" DROP COLUMN "notes";
