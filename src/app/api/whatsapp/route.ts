import { NextResponse } from "next/server";
import twilio from "twilio";
import { answerWhatsAppQuestion } from "@/lib/whatsapp-ai";

function authorizedNumbers() {
  return new Set(
    (process.env.WHATSAPP_AUTHORIZED_NUMBERS ?? "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean)
  );
}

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

  // Unauthorized senders get an empty TwiML response (no reply), rather than
  // an error that would confirm the bot's existence to unknown numbers.
  if (!authorizedNumbers().has(from)) {
    return xmlResponse(twiml);
  }

  if (!body) {
    twiml.message("Lütfen bir soru yazın.");
    return xmlResponse(twiml);
  }

  const answer = await answerWhatsAppQuestion(body);
  twiml.message(answer);

  return xmlResponse(twiml);
}
