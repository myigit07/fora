-- App session revocation: users.session_version (copied into the JWT at login;
-- a mismatch ends every session of the user) and per-device logout revocations
-- keyed by the JWT's `sid` claim. Additive only — old code keeps working.
-- Down (manual rollback):
--   DROP TABLE "user_session_revocations";
--   ALTER TABLE "users" DROP COLUMN "session_version";
--   (Postgres cannot drop the enum value "SESSIONS_REVOKED"; leaving it is harmless.)
-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'SESSIONS_REVOKED';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "session_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "user_session_revocations" (
    "sid" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_session_revocations_pkey" PRIMARY KEY ("sid")
);

-- CreateIndex
CREATE INDEX "user_session_revocations_user_id_idx" ON "user_session_revocations"("user_id");

-- CreateIndex
CREATE INDEX "user_session_revocations_expires_at_idx" ON "user_session_revocations"("expires_at");

-- AddForeignKey
ALTER TABLE "user_session_revocations" ADD CONSTRAINT "user_session_revocations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

