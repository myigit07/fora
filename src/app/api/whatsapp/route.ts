import { NextResponse } from "next/server";
import twilio from "twilio";
import { answerWhatsAppQuestion, WHATSAPP_FALLBACK_MESSAGE } from "@/lib/whatsapp-ai";
import { errorSummary } from "@/lib/log-safe";

function xmlResponse(twiml: InstanceType<typeof twilio.twiml.MessagingResponse>) {
  return new NextResponse(twiml.toString(), {
    headers: { "Content-Type": "text/xml" },
  });
}

export async function POST(req: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    return new NextResponse("Server misconfigured", { status: 500 });
  }

  const formData = await req.formData();
  const params: Record<string, string> = {};
  formData.forEach((value, key) => {
    params[key] = String(value);
  });

  // The signature is computed over the exact public webhook URL Twilio is
  // configured to POST to — reconstruct it from NEXTAUTH_URL rather than
  // req.url, which can differ behind a proxy (protocol/host rewriting).
  const webhookUrl = process.env.NEXTAUTH_URL
    ? `${process.env.NEXTAUTH_URL}/api/whatsapp`
    : req.url;

  const signature = req.headers.get("x-twilio-signature");
  const isValidSignature =
    !!signature && twilio.validateRequest(authToken, signature, webhookUrl, params);

  if (!isValidSignature) {
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const from = (params.From ?? "").replace(/^whatsapp:/, "").trim();
  const body = (params.Body ?? "").trim();

  const twiml = new twilio.twiml.MessagingResponse();

  // Past the signature check every failure still answers with TwiML (generic
  // text, 200) instead of a 500 with no reply; the real error is only logged
  // as errorSummary (no number, no message body).
  // Access (number → linked active, non-SATIS user) is decided per message in
  // answerWhatsAppQuestion via src/lib/whatsapp-access.ts; there is no env-var
  // fallback — a number must be registered and linked to a user in /admin.
  try {
    if (!body) {
      twiml.message("Lütfen bir soru yazın.");
      return xmlResponse(twiml);
    }

    const answer = await answerWhatsAppQuestion(body, from);
    twiml.message(answer);
    return xmlResponse(twiml);
  } catch (e) {
    console.error("[whatsapp] istek işlenemedi:", errorSummary(e));
    const fallback = new twilio.twiml.MessagingResponse();
    fallback.message(WHATSAPP_FALLBACK_MESSAGE);
    return xmlResponse(fallback);
  }
}
