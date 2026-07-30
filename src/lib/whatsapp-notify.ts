import twilio from "twilio";
import { prisma } from "@/lib/prisma";
import type { NotificationEventType } from "@/generated/prisma/client";

/**
 * Sends a WhatsApp notification to every number authorized for the given
 * company (WhatsAppAuthorization rows with role YONETICI or FINANS — SATIS
 * numbers can't exist in that table, but the filter guards the invariant).
 *
 * Scoped by companyId: notifications triggered by one tenant's actions must
 * never reach another tenant's numbers.
 *
 * Respects the company's NotificationSetting for the event type — a missing
 * row means enabled (default on).
 *
 * Never throws — like audit logging (src/lib/audit-log.ts), a notification
 * failure must never break the business action that triggered it. Missing
 * Twilio configuration is also a silent no-op.
 */
export async function sendWhatsAppNotification(
  companyId: string,
  eventType: NotificationEventType,
  message: string
): Promise<void> {
  try {
    // TODO: temporary debug tracing ([whatsapp-notify] lines) — remove once
    // the "notifications not arriving" issue is confirmed fixed in production.
    console.log(`[whatsapp-notify] ${eventType} companyId=${companyId}: başladı`);

    const setting = await prisma.notificationSetting.findUnique({
      where: { companyId_eventType: { companyId, eventType } },
    });
    console.log(
      `[whatsapp-notify] ayar: ${setting ? `enabled=${setting.enabled}` : "kayıt yok (varsayılan: açık)"}`
    );
    if (setting && !setting.enabled) return;

    const recipients = await prisma.whatsAppAuthorization.findMany({
      where: { companyId, role: { in: ["YONETICI", "FINANS"] } },
      select: { phoneNumber: true },
    });
    console.log(`[whatsapp-notify] alıcı sayısı: ${recipients.length}`);
    if (recipients.length === 0) return;

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER;
    if (!accountSid || !authToken || !fromNumber) {
      console.error(
        "WhatsApp bildirimi atlandı: Twilio ortam değişkenleri eksik (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_NUMBER)."
      );
      return;
    }

    const client = twilio(accountSid, authToken);
    const results = await Promise.allSettled(
      recipients.map((recipient) =>
        client.messages.create({
          from: fromNumber,
          to: `whatsapp:${recipient.phoneNumber}`,
          body: message,
        })
      )
    );
    results.forEach((result, i) => {
      if (result.status === "rejected") {
        console.error(
          `[whatsapp-notify] gönderilemedi (${recipients[i].phoneNumber}):`,
          result.reason
        );
      } else {
        // Twilio accepted the message — delivery can still fail async (see
        // Twilio Console > Monitor > Logs > Messaging for the final status).
        console.log(
          `[whatsapp-notify] Twilio kabul etti (${recipients[i].phoneNumber}): sid=${result.value.sid} status=${result.value.status}`
        );
      }
    });
  } catch (e) {
    console.error("WhatsApp bildirimi gönderilemedi:", e);
  }
}
