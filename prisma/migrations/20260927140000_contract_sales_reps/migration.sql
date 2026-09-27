-- Satış temsilcileri Sözleşme seviyesine taşınır (Madde 3):
--   Sale.salesManagerId ("Satış Temsilcisi")  → ContractInitialSalesRep ("İlk Satış Temsilcisi", değişmez)
--   Sale.salesRepId     ("Satış Sorumlusu")   → ContractCurrentSalesRep ("Güncel Satış Temsilcisi")
-- Her iki alan çoklu (1+ kişi). Güncel'in her ekleme/çıkarması ContractSalesRepHistory'ye
-- append-only yazılır. Mevcut değerler (sözleşme başına tekil, FK) bire-bir taşınır;
-- taşınan her Güncel kayıt için tarihçeye bir ADDED satırı ("Sistem (veri taşıma)") yazılır.
-- Sonra Sale üzerindeki iki kolon kaldırılır.

-- CreateEnum
CREATE TYPE "SalesRepChangeAction" AS ENUM ('ADDED', 'REMOVED');

-- CreateTable
CREATE TABLE "contract_initial_sales_reps" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_initial_sales_reps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_current_sales_reps" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_current_sales_reps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_sales_rep_history" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "user_id" TEXT,
    "user_name" TEXT NOT NULL,
    "action" "SalesRepChangeAction" NOT NULL,
    "changed_by_id" TEXT,
    "changed_by_name" TEXT NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_sales_rep_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contract_initial_sales_reps_user_id_idx" ON "contract_initial_sales_reps"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_initial_sales_reps_contract_id_user_id_key" ON "contract_initial_sales_reps"("contract_id", "user_id");

-- CreateIndex
CREATE INDEX "contract_current_sales_reps_user_id_idx" ON "contract_current_sales_reps"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_current_sales_reps_contract_id_user_id_key" ON "contract_current_sales_reps"("contract_id", "user_id");

-- CreateIndex
CREATE INDEX "contract_sales_rep_history_contract_id_changed_at_idx" ON "contract_sales_rep_history"("contract_id", "changed_at");

-- AddForeignKey
ALTER TABLE "contract_initial_sales_reps" ADD CONSTRAINT "contract_initial_sales_reps_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_initial_sales_reps" ADD CONSTRAINT "contract_initial_sales_reps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_current_sales_reps" ADD CONSTRAINT "contract_current_sales_reps_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_current_sales_reps" ADD CONSTRAINT "contract_current_sales_reps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sales_rep_history" ADD CONSTRAINT "contract_sales_rep_history_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sales_rep_history" ADD CONSTRAINT "contract_sales_rep_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sales_rep_history" ADD CONSTRAINT "contract_sales_rep_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Veri taşıma: İlk Satış Temsilcisi ← sales.sales_manager_id
INSERT INTO "contract_initial_sales_reps" ("id", "contract_id", "user_id", "sort_order", "created_at")
SELECT gen_random_uuid()::text, x."contract_id", x."user_id",
       (ROW_NUMBER() OVER (PARTITION BY x."contract_id" ORDER BY x."user_id") - 1)::int,
       c."created_at"
FROM (SELECT DISTINCT "contract_id", "sales_manager_id" AS "user_id"
      FROM "sales" WHERE "contract_id" IS NOT NULL AND "sales_manager_id" IS NOT NULL) x
JOIN "contracts" c ON c."id" = x."contract_id";

-- Veri taşıma: Güncel Satış Temsilcisi ← sales.sales_rep_id
INSERT INTO "contract_current_sales_reps" ("id", "contract_id", "user_id", "added_at")
SELECT gen_random_uuid()::text, x."contract_id", x."user_id", c."created_at"
FROM (SELECT DISTINCT "contract_id", "sales_rep_id" AS "user_id"
      FROM "sales" WHERE "contract_id" IS NOT NULL AND "sales_rep_id" IS NOT NULL) x
JOIN "contracts" c ON c."id" = x."contract_id";

-- Tarihçe: taşınan her Güncel kayıt için bir ADDED satırı.
INSERT INTO "contract_sales_rep_history" ("id", "contract_id", "user_id", "user_name", "action", "changed_by_id", "changed_by_name", "changed_at")
SELECT gen_random_uuid()::text, r."contract_id", r."user_id", u."name", 'ADDED', NULL, 'Sistem (veri taşıma)', r."added_at"
FROM "contract_current_sales_reps" r
JOIN "users" u ON u."id" = r."user_id";

-- DropForeignKey
ALTER TABLE "sales" DROP CONSTRAINT "sales_sales_rep_id_fkey";

-- DropForeignKey
ALTER TABLE "sales" DROP CONSTRAINT "sales_sales_manager_id_fkey";

-- AlterTable
ALTER TABLE "sales" DROP COLUMN "sales_manager_id",
DROP COLUMN "sales_rep_id";

