-- CreateTable
CREATE TABLE "apartment_feature_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "apartment_feature_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "apartment_feature_options_company_id_idx" ON "apartment_feature_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "apartment_feature_options_company_id_name_key" ON "apartment_feature_options"("company_id", "name");

-- Data backfill: provision the default "Daire özellikleri" catalog for every
-- EXISTING company (new companies get it via provisionCompanyCatalogs). Mirrors
-- the Faz 1b per-company fan-out. Ids use randomblob hex (SQLite has no cuid) —
-- the id is just an opaque unique key. sort_order follows the canonical list
-- order. INSERT OR IGNORE keeps it a no-op against the [company_id, name] unique
-- if the row somehow already exists.
INSERT OR IGNORE INTO "apartment_feature_options" ("id", "company_id", "name", "is_active", "sort_order", "created_at")
SELECT lower(hex(randomblob(16))), c."id", f."name", true, f."ord", CURRENT_TIMESTAMP
FROM "companies" c
CROSS JOIN (
            SELECT 'Buzdolabı' AS name, 0 AS ord
  UNION ALL SELECT 'Çamaşır makinesi', 1
  UNION ALL SELECT 'Bulaşık makinesi', 2
  UNION ALL SELECT 'Davlumbaz', 3
  UNION ALL SELECT 'Ocak', 4
  UNION ALL SELECT 'Fırın', 5
  UNION ALL SELECT 'Mikrodalga', 6
  UNION ALL SELECT 'Ani su ısıtıcı', 7
  UNION ALL SELECT 'Odalarda klima', 8
  UNION ALL SELECT 'Banyolar yerden ısıtma', 9
  UNION ALL SELECT 'Tüm daireler yerden ısıtma', 10
) f;
