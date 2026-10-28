import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { isCloudflareIp } from "@/lib/client-ip";

// TEMPORARY diagnosis probe (staging only) — shows the masked shape of the proxy
// headers the app receives, to fix client-IP extraction. Remove after measuring.
// Answers 404 unless the service runs in Railway's "staging" environment AND the
// ?t= token matches this hash (the token itself is never committed).
const TOKEN_SHA256 = "6c7041512a31cd4338118d0dd061ada80125604c4af6c7fdda68961191272c91";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function maskIp(ip: string): string {
  const v = ip.trim();
  if (isIP(v) === 4) return v.split(".").slice(0, 3).join(".") + ".x";
  if (isIP(v) === 6) return v.split(":").slice(0, 3).join(":") + "::/48";
  return "(IP değil)";
}

function describe(ip: string) {
  const v = ip.trim();
  const kind = isIP(v) === 0 ? "geçersiz" : isCloudflareIp(v) ? "cloudflare" :
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|fd|fc)/i.test(v) ? "özel" : "genel";
  return { ip: maskIp(v), tür: kind };
}

const notFound = () => new Response("Not Found", { status: 404 });

export function GET(req: Request) {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== "staging") return notFound();
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const got = createHash("sha256").update(t).digest();
  if (!timingSafeEqual(got, Buffer.from(TOKEN_SHA256, "hex"))) return notFound();

  const h = req.headers;
  const xff = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ipish = /(\d{1,3}\.){3}\d{1,3}|[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}/gi;
  const ipHeaders: Record<string, string> = {};
  for (const [name, value] of h) {
    if (name === "cookie" || name === "authorization") continue;
    if (ipish.test(value)) ipHeaders[name] = value.replace(ipish, (m) => (isIP(m) ? maskIp(m) : m));
    ipish.lastIndex = 0;
  }
  return Response.json({
    xffHopSayısı: xff.length,
    xff: xff.map(describe),
    xRealIp: h.get("x-real-ip") ? describe(h.get("x-real-ip")!) : null,
    cfConnectingIpVar: h.has("cf-connecting-ip"),
    ipİçerenBaşlıklar: ipHeaders,
    tümBaşlıkAdları: [...h.keys()].sort(),
  }, { headers: { "cache-control": "no-store" } });
}
