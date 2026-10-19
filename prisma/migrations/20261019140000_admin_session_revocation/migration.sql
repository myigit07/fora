-- Admin session tokens become revocable (src/lib/admin-session.ts) and admin
-- login/logout is audited under its own entity type.
-- Down (manual rollback): DROP TABLE IF EXISTS "admin_session_revocations";
-- (Postgres cannot drop an enum value; an unused 'ADMIN' value is harmless.)

-- AlterEnum
ALTER TYPE "AuditEntityType" ADD VALUE 'ADMIN';

-- CreateTable
CREATE TABLE "admin_session_revocations" (
    "jti" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_session_revocations_pkey" PRIMARY KEY ("jti")
);

-- CreateIndex
CREATE INDEX "admin_session_revocations_expires_at_idx" ON "admin_session_revocations"("expires_at");
