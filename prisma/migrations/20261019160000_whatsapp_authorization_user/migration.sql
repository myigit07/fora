-- WhatsApp numbers belong to a user: the bot serves a number only while its linked
-- user is active and not SATIS (status + role read live from users). The per-row
-- role copy is dropped. Existing rows get user_id NULL = inert until an admin
-- links them in /admin.
-- Down (manual rollback):
--   ALTER TABLE "whatsapp_authorizations" DROP CONSTRAINT "whatsapp_authorizations_user_id_fkey";
--   DROP INDEX "whatsapp_authorizations_user_id_idx";
--   ALTER TABLE "whatsapp_authorizations" DROP COLUMN "user_id",
--     ADD COLUMN "role" "Role" NOT NULL DEFAULT 'FINANS';

-- AlterTable
ALTER TABLE "whatsapp_authorizations" DROP COLUMN "role",
ADD COLUMN     "user_id" TEXT;

-- CreateIndex
CREATE INDEX "whatsapp_authorizations_user_id_idx" ON "whatsapp_authorizations"("user_id");

-- AddForeignKey
ALTER TABLE "whatsapp_authorizations" ADD CONSTRAINT "whatsapp_authorizations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
