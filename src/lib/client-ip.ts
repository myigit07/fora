import { BlockList, isIP } from "node:net";
import { headers } from "next/headers";

type HeaderGetter = { get(name: string): string | null };

// Cloudflare's published edge ranges (https://www.cloudflare.com/ips-v4 and /ips-v6,
// fetched 2026-10-22). They change rarely; an edge IP missing here only means its
// requests fall back to the peer IP (Cloudflare's), never that a spoof is trusted.
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
  "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
  "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];

const cloudflare = new BlockList();
for (const cidr of CLOUDFLARE_RANGES) {
  const [net, bits] = cidr.split("/");
  cloudflare.addSubnet(net, Number(bits), net.includes(":") ? "ipv6" : "ipv4");
}

/** A syntactically valid IP (IPv4-mapped IPv6 unwrapped), else null. */
function normalizeIp(value: string | null | undefined): string | null {
  const v = value?.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "");
  return v && isIP(v) ? v : null;
}

export function isCloudflareIp(ip: string): boolean {
  const v = normalizeIp(ip);
  if (!v) return false;
  return cloudflare.check(v, isIP(v) === 6 ? "ipv6" : "ipv4");
}

// Measured on staging (header probe vs. Railway's HTTP-log srcIp): Railway's edge
// DISCARDS client-sent X-Forwarded-For / X-Real-IP and writes the connection it saw
// (= srcIp) into X-Real-IP and as the LEFT-most X-Forwarded-For entry; an internal
// Railway hop then APPENDS its own, changing public IP on the right
// ("client, railway-hop"). So the peer Railway saw is X-Real-IP, else the left-most
// X-Forwarded-For entry — never the right-most one.
//
// Both Cloudflare states, measured in production:
// - DNS only (grey cloud): the peer IS the client. A client-sent CF-Connecting-IP
//   reaches the app untouched (measured: no one strips it), so it must NOT be trusted.
// - Proxied (orange cloud, app.forapp.online): Railway's edge recognizes Cloudflare and
//   ALREADY resolves the real client — its HTTP-log srcIp and X-Real-IP are the
//   visitor, not a Cloudflare edge. So the peer is the real client and the gate below
//   does not fire today.
// The CF-Connecting-IP gate stays as a fallback in case Railway ever hands us the
// Cloudflare edge as the peer: Cloudflare overwrites that header with the real
// client, so it is trusted ONLY when the peer is inside Cloudflare's
// ranges. Spoofing it would require connecting from a Cloudflare IP, and Cloudflare
// sets the header itself on everything it forwards (incl. Worker subrequests). A
// client bypassing Cloudflare to hit Railway directly is its own peer → header ignored.
export function clientIpFrom(h: HeaderGetter): string | null {
  const firstForwarded = h.get("x-forwarded-for")?.split(",")[0];
  const peer = normalizeIp(h.get("x-real-ip")) ?? normalizeIp(firstForwarded);
  if (peer && isCloudflareIp(peer)) {
    const cf = normalizeIp(h.get("cf-connecting-ip"));
    if (cf) return cf;
  }
  return peer;
}

/** Client IP of the current request; null outside a request scope. */
export async function getClientIp(): Promise<string | null> {
  try {
    return clientIpFrom(await headers());
  } catch {
    return null;
  }
}
