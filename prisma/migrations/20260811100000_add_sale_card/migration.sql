-- AlterTable: add Satış Kartı (Sale Card) fields to sales. All nullable so
-- existing historical sales are untouched. Enum columns are stored as TEXT
-- (SQLite has no native enum type; the enum is enforced at the Prisma layer).
ALTER TABLE "sales" ADD COLUMN "sales_channel" TEXT;
ALTER TABLE "sales" ADD COLUMN "agency_rep_name" TEXT;
ALTER TABLE "sales" ADD COLUMN "delivery_delay_penalty_eur" DECIMAL;
ALTER TABLE "sales" ADD COLUMN "apartment_features" JSONB;

-- CreateTable: repeatable "Masraf kalemleri" line-items for a sale
CREATE TABLE "sale_expense_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "expense_item" TEXT NOT NULL,
    "payer" TEXT NOT NULL,
    "amount_eur" DECIMAL NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sale_expense_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "sale_expense_items_sale_id_idx" ON "sale_expense_items"("sale_id");
