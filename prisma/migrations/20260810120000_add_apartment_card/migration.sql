-- AlterTable: add Daire Kartı (Apartment Card) fields to apartments. All
-- nullable so pre-existing rows are untouched. Brüt m² stays as the existing
-- area_m2 column; net_area_m2 is the new Net m². Ada/Parsel/Adres are NOT stored
-- here — they are pulled live from the linked project.
ALTER TABLE "apartments" ADD COLUMN "net_area_m2" DECIMAL;
ALTER TABLE "apartments" ADD COLUMN "bathroom_count" INTEGER;
ALTER TABLE "apartments" ADD COLUMN "balcony_count" INTEGER;
ALTER TABLE "apartments" ADD COLUMN "list_price_eur" DECIMAL;
ALTER TABLE "apartments" ADD COLUMN "plan_key" TEXT;

-- CreateTable: append-only history of a Daire's note (mirrors customer_notes)
CREATE TABLE "apartment_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "apartment_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,
    CONSTRAINT "apartment_notes_apartment_id_fkey" FOREIGN KEY ("apartment_id") REFERENCES "apartments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "apartment_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "apartment_notes_apartment_id_created_at_idx" ON "apartment_notes"("apartment_id", "created_at");

-- CreateTable: global facade-option catalog (mirrors apartment_type_options)
CREATE TABLE "facade_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "facade_options_name_key" ON "facade_options"("name");

-- Seed common default facade options (idempotent by unique name; ordered by
-- sort_order). Managed thereafter from /admin — never deleted, only deactivated.
INSERT INTO "facade_options" ("id", "name", "sort_order") VALUES
  (lower(hex(randomblob(16))), 'Kuzey', 0),
  (lower(hex(randomblob(16))), 'Güney', 1),
  (lower(hex(randomblob(16))), 'Doğu', 2),
  (lower(hex(randomblob(16))), 'Batı', 3),
  (lower(hex(randomblob(16))), 'Kuzey-Doğu', 4),
  (lower(hex(randomblob(16))), 'Kuzey-Batı', 5),
  (lower(hex(randomblob(16))), 'Güney-Doğu', 6),
  (lower(hex(randomblob(16))), 'Güney-Batı', 7);
