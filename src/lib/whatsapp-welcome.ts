import "server-only";
import twilio from "twilio";

const WELCOME_MESSAGE =
  "Merhaba! 👋 Ben FORA asistanıyım.\n\n" +
  "Artık bana finansal sorularınızı sorabilirsiniz.\n\n" +
  "Örnek: 'Bu ay beklenen tahsilatımız ne kadar?'\n\n" +
  "Size nasıl yardımcı olabilirim?";

/**
 * Sends the welcome WhatsApp message to a newly authorized number. Callers
 * should catch and log failures rather than let them block the caller's own
 * success path — a Twilio hiccup shouldn't stop the number from being saved.
 */
export async function sendWhatsAppWelcomeMessage(phoneNumber: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER;
  if (!accountSid || !authToken || !fromNumber) {
    throw new Error(
      "Twilio ortam değişkenleri eksik (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_NUMBER)."
    );
  }

  const client = twilio(accountSid, authToken);
  await client.messages.create({
    from: fromNumber,
    to: `whatsapp:${phoneNumber}`,
    body: WELCOME_MESSAGE,
  });
}
