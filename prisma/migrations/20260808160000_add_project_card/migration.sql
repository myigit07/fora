-- AlterTable: add Proje Kartı (Project Card) fields to projects
ALTER TABLE "projects" ADD COLUMN "province" TEXT;
ALTER TABLE "projects" ADD COLUMN "district" TEXT;
ALTER TABLE "projects" ADD COLUMN "neighborhood" TEXT;
ALTER TABLE "projects" ADD COLUMN "ada" TEXT;
ALTER TABLE "projects" ADD COLUMN "parsel" TEXT;
ALTER TABLE "projects" ADD COLUMN "address" TEXT;
ALTER TABLE "projects" ADD COLUMN "land_area_m2" DECIMAL;
ALTER TABLE "projects" ADD COLUMN "project_type" TEXT;
ALTER TABLE "projects" ADD COLUMN "block_count" INTEGER;
ALTER TABLE "projects" ADD COLUMN "planned_completion_date" DATETIME;
ALTER TABLE "projects" ADD COLUMN "completion_percent" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "projects" ADD COLUMN "construction_status" TEXT;
ALTER TABLE "projects" ADD COLUMN "site_features" JSONB;

-- CreateTable: global apartment-type-option catalog (mirrors expense_item_types)
CREATE TABLE "apartment_type_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "apartment_type_options_name_key" ON "apartment_type_options"("name");

-- Seed common default apartment types (idempotent by unique name; ordered by
-- sort_order). Managed thereafter from /admin — never deleted, only deactivated.
INSERT INTO "apartment_type_options" ("id", "name", "sort_order") VALUES
  (lower(hex(randomblob(16))), 'Stüdyo', 0),
  (lower(hex(randomblob(16))), '1+1', 1),
  (lower(hex(randomblob(16))), '1.5+1', 2),
  (lower(hex(randomblob(16))), '2+1', 3),
  (lower(hex(randomblob(16))), '2+1 Dubleks', 4),
  (lower(hex(randomblob(16))), '3+1', 5),
  (lower(hex(randomblob(16))), '3+1 Dubleks', 6),
  (lower(hex(randomblob(16))), '4+1', 7),
  (lower(hex(randomblob(16))), '4+1 Dubleks', 8),
  (lower(hex(randomblob(16))), '5+1', 9),
  (lower(hex(randomblob(16))), 'Penthouse', 10);
