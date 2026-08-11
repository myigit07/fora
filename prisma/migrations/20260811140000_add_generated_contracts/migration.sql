-- Phase 2: contract generation. Stores each filled contract .docx generated for
-- a Sale (retrievable later from the Satış Kartı "Sözleşme Geçmişi" section).
-- (Enum additions AuditAction.CONTRACT_GENERATED / AuditEntityType.GENERATED_CONTRACT
-- are not represented in SQLite DDL — Prisma stores enums as TEXT.)

-- CreateTable
CREATE TABLE "generated_contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "template_id" TEXT,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "generated_by_name" TEXT NOT NULL,
    "generated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "generated_contracts_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "generated_contracts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "contract_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "generated_contracts_sale_id_generated_at_idx" ON "generated_contracts"("sale_id", "generated_at");
