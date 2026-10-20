-- Audit coverage: DOWNLOAD (sensitive file opened via /api/dosyalar), WHATSAPP_QUESTION
-- (answered-question metadata, never the text) and entity types REPORT, AUDIT_LOG, WHATSAPP
-- for export/WhatsApp rows. Additive only.
-- Down: Postgres cannot drop enum values; unused values are harmless.
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'DOWNLOAD';
ALTER TYPE "AuditAction" ADD VALUE 'WHATSAPP_QUESTION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditEntityType" ADD VALUE 'REPORT';
ALTER TYPE "AuditEntityType" ADD VALUE 'AUDIT_LOG';
ALTER TYPE "AuditEntityType" ADD VALUE 'WHATSAPP';

