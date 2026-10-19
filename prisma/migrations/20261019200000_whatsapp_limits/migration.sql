-- WhatsApp webhook limits: MessageSid dedup (replay / Twilio retry) and a per-company
-- daily AI question counter. Additive only — old code keeps working against it.
-- Down:
--   DROP TABLE "whatsapp_daily_usage";
--   DROP TABLE "whatsapp_inbound_messages";
-- CreateTable
CREATE TABLE "whatsapp_inbound_messages" (
    "message_sid" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_inbound_messages_pkey" PRIMARY KEY ("message_sid")
);

-- CreateTable
CREATE TABLE "whatsapp_daily_usage" (
    "company_id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_daily_usage_pkey" PRIMARY KEY ("company_id","day")
);

-- CreateIndex
CREATE INDEX "whatsapp_inbound_messages_created_at_idx" ON "whatsapp_inbound_messages"("created_at");

-- AddForeignKey
ALTER TABLE "whatsapp_daily_usage" ADD CONSTRAINT "whatsapp_daily_usage_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

