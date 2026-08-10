-- AlterTable: add Acente Kartı (Agency Card) fields to agents. All nullable so
-- pre-existing rows are untouched. Ünvan reuses the existing firm_name column.
ALTER TABLE "agents" ADD COLUMN "tax_no" TEXT;
ALTER TABLE "agents" ADD COLUMN "owner" TEXT;
ALTER TABLE "agents" ADD COLUMN "signature_circular_key" TEXT;
ALTER TABLE "agents" ADD COLUMN "legal_address" TEXT;
ALTER TABLE "agents" ADD COLUMN "collection_authorized_person" TEXT;
ALTER TABLE "agents" ADD COLUMN "commission_rate_note" TEXT;

-- CreateTable: append-only history of an agent's note (mirrors customer_notes)
CREATE TABLE "agent_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agent_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,
    CONSTRAINT "agent_notes_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "agent_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "agent_notes_agent_id_created_at_idx" ON "agent_notes"("agent_id", "created_at");

-- CreateTable: repeatable, structured bank-account records (mirrors company_bank_accounts)
CREATE TABLE "agent_bank_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agent_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bank_name_branch" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "swift" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_bank_accounts_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "agent_bank_accounts_agent_id_idx" ON "agent_bank_accounts"("agent_id");

-- CreateTable: repeatable office/branch addresses (separate from agents.legal_address)
CREATE TABLE "agent_office_addresses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agent_id" TEXT NOT NULL,
    "label" TEXT,
    "address" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_office_addresses_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "agent_office_addresses_agent_id_idx" ON "agent_office_addresses"("agent_id");
