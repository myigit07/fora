import { headers } from "next/headers";

type HeaderGetter = { get(name: string): string | null };

// The app sits behind Railway's HTTP edge only (Cloudflare records are DNS-only,
// docs/dev/domains.md). The edge REPLACES any client-sent X-Forwarded-For /
// X-Real-IP (verified on staging: spoofed values never reached the app), so its
// value is the TCP peer it saw. The RIGHT-most X-Forwarded-For entry is used so
// that this stays correct even if the edge ever switched to appending. If a
// proxy is ever put in front of Railway (e.g. Cloudflare orange cloud), this
// would see that proxy's IP — switch to its client header (CF-Connecting-IP)
// together with that change.
export function clientIpFrom(h: HeaderGetter): string | null {
  const forwardedFor = h.get("x-forwarded-for");
  const last = forwardedFor
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .pop();
  return last || h.get("x-real-ip")?.trim() || null;
}

/** Client IP of the current request; null outside a request scope. */
export async function getClientIp(): Promise<string | null> {
  try {
    return clientIpFrom(await headers());
  } catch {
    return null;
  }
}
