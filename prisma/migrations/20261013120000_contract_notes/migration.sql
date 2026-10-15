-- Sözleşme Kartı "Sözleşme Notu" (ContractNote): yalnız EKLEME — yeni tablo + index + FK.
-- Mevcut tablo/kolon değişmez; eski kod bu tabloyu okumadığı için migrate edilmiş DB ile çalışır.
-- CreateTable
CREATE TABLE "contract_notes" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,

    CONSTRAINT "contract_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contract_notes_contract_id_created_at_idx" ON "contract_notes"("contract_id", "created_at");

-- AddForeignKey
ALTER TABLE "contract_notes" ADD CONSTRAINT "contract_notes_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_notes" ADD CONSTRAINT "contract_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

