-- İmzalı Sözleşme yüklemeleri (Sözleşme Kartı): ıslak imzalı sözleşmenin taranmış
-- PDF'i. Append-only — her yükleme ayrı satır. Salt ekleme (additive) migration.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'SIGNED_CONTRACT_UPLOADED';

-- CreateTable
CREATE TABLE "signed_contract_uploads" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "uploaded_by_id" TEXT,
    "uploaded_by_name" TEXT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signed_contract_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "signed_contract_uploads_contract_id_uploaded_at_idx" ON "signed_contract_uploads"("contract_id", "uploaded_at");

-- AddForeignKey
ALTER TABLE "signed_contract_uploads" ADD CONSTRAINT "signed_contract_uploads_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signed_contract_uploads" ADD CONSTRAINT "signed_contract_uploads_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

