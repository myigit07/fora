-- AlterTable
ALTER TABLE "projects" ADD COLUMN "store_features" JSONB;

-- CreateTable
CREATE TABLE "store_feature_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ru" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_feature_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "store_feature_options_company_id_idx" ON "store_feature_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_feature_options_company_id_name_key" ON "store_feature_options"("company_id", "name");
