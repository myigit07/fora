import "server-only";
import twilio from "twilio";
import { prisma } from "@/lib/prisma";
import type { NotificationEventType } from "@/generated/prisma/client";
import { errorSummary, maskPhone } from "@/lib/log-safe";
import { whatsAppNotificationRecipients } from "@/lib/whatsapp-access";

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
    const setting = await prisma.notificationSetting.findUnique({
      where: { companyId_eventType: { companyId, eventType } },
    });
    if (setting && !setting.enabled) return;

    // Only numbers whose linked user is active and currently FINANS/YONETICI.
    const recipients = (await whatsAppNotificationRecipients(companyId)).map((phoneNumber) => ({ phoneNumber }));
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
    // Only Twilio rejections are logged; delivery status of accepted messages is in
    // Twilio Console > Monitor > Logs > Messaging.
    results.forEach((result, i) => {
      if (result.status === "rejected") {
        console.error(
          `[whatsapp-notify] ${eventType} gönderilemedi (${maskPhone(recipients[i].phoneNumber)}):`,
          errorSummary(result.reason)
        );
      }
    });
  } catch (e) {
    console.error("[whatsapp-notify] bildirim gönderilemedi:", errorSummary(e));
  }
}
