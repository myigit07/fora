-- Phase 1: contract-generation infrastructure + missing card fields.
-- (Enum additions like AuditEntityType.CONTRACT_TEMPLATE are not represented in
-- SQLite DDL — Prisma stores enums as TEXT — so there is no ALTER TYPE here.)

-- AlterTable: Müşteri Kartı — Anne adı / Baba adı (nullable, existing rows untouched).
ALTER TABLE "customers" ADD COLUMN "mother_name" TEXT;
ALTER TABLE "customers" ADD COLUMN "father_name" TEXT;

-- AlterTable: Acente Kartı — "Yetkili" (authorized representative), DISTINCT from
-- the existing "owner"/Sahibi column (nullable, existing rows untouched).
ALTER TABLE "agents" ADD COLUMN "authorized_person" TEXT;

-- CreateTable: per-company Word (.docx) contract templates. Only one row is
-- active per company at a time; replacing marks the previous rows inactive
-- (never hard-deleted), so file_key references and history are retained.
CREATE TABLE "contract_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "company_id" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contract_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "contract_templates_company_id_is_active_idx" ON "contract_templates"("company_id", "is_active");
