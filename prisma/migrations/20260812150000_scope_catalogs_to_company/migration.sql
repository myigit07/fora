-- Scope the four global config catalogs (expense items, apartment types,
-- facades, currencies) to a Company. Each catalog gains a required company_id,
-- its unique constraint moves from (name) to (company_id, name), and a
-- company_id index is added.
--
-- Existing global rows are fanned out into a per-company copy (CROSS JOIN
-- companies), so every existing company keeps the exact set of options it
-- implicitly had. This runs inside the schema migration on purpose so that
-- `prisma migrate deploy` (production) provisions existing companies without a
-- separate data step — no empty-dropdown window. New ids are generated with
-- randomblob (nothing references catalog rows by id — values are stored
-- denormalised as strings), isActive/sortOrder/createdAt are preserved.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

-- expense_item_types
CREATE TABLE "new_expense_item_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "expense_item_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_expense_item_types" ("id", "company_id", "name", "is_active", "sort_order", "created_at")
SELECT lower(hex(randomblob(16))), c."id", o."name", o."is_active", o."sort_order", o."created_at"
FROM "expense_item_types" o CROSS JOIN "companies" c;
DROP TABLE "expense_item_types";
ALTER TABLE "new_expense_item_types" RENAME TO "expense_item_types";
CREATE UNIQUE INDEX "expense_item_types_company_id_name_key" ON "expense_item_types"("company_id", "name");
CREATE INDEX "expense_item_types_company_id_idx" ON "expense_item_types"("company_id");

-- apartment_type_options
CREATE TABLE "new_apartment_type_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "apartment_type_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_apartment_type_options" ("id", "company_id", "name", "is_active", "sort_order", "created_at")
SELECT lower(hex(randomblob(16))), c."id", o."name", o."is_active", o."sort_order", o."created_at"
FROM "apartment_type_options" o CROSS JOIN "companies" c;
DROP TABLE "apartment_type_options";
ALTER TABLE "new_apartment_type_options" RENAME TO "apartment_type_options";
CREATE UNIQUE INDEX "apartment_type_options_company_id_name_key" ON "apartment_type_options"("company_id", "name");
CREATE INDEX "apartment_type_options_company_id_idx" ON "apartment_type_options"("company_id");

-- facade_options
CREATE TABLE "new_facade_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "facade_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_facade_options" ("id", "company_id", "name", "is_active", "sort_order", "created_at")
SELECT lower(hex(randomblob(16))), c."id", o."name", o."is_active", o."sort_order", o."created_at"
FROM "facade_options" o CROSS JOIN "companies" c;
DROP TABLE "facade_options";
ALTER TABLE "new_facade_options" RENAME TO "facade_options";
CREATE UNIQUE INDEX "facade_options_company_id_name_key" ON "facade_options"("company_id", "name");
CREATE INDEX "facade_options_company_id_idx" ON "facade_options"("company_id");

-- currency_options
CREATE TABLE "new_currency_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "currency_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_currency_options" ("id", "company_id", "name", "is_active", "sort_order", "created_at")
SELECT lower(hex(randomblob(16))), c."id", o."name", o."is_active", o."sort_order", o."created_at"
FROM "currency_options" o CROSS JOIN "companies" c;
DROP TABLE "currency_options";
ALTER TABLE "new_currency_options" RENAME TO "currency_options";
CREATE UNIQUE INDEX "currency_options_company_id_name_key" ON "currency_options"("company_id", "name");
CREATE INDEX "currency_options_company_id_idx" ON "currency_options"("company_id");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
