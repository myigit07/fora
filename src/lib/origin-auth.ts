// Origin lockdown (layer 1, app): Cloudflare adds ORIGIN_AUTH_HEADER with a
// secret to every proxied request (Transform Rule); a request that reaches
// Railway directly (bypassing Cloudflare) lacks it and gets 403 in src/proxy.ts.
// Pure and edge-safe (Web Crypto only), tested by `npm run test:origin-auth`.
//
// Fail-safe: with ORIGIN_AUTH_SECRET unset/blank the check is OFF (every request
// passes) — the feature turns on only when the variable is set deliberately, and
// removing it (Railway redeploys on a variable change) turns it off again.

export const ORIGIN_AUTH_HEADER = "x-origin-auth";

/**
 * Paths that never require the header: Railway's deploy healthcheck calls
 * /api/health directly (Host healthcheck.railway.app, not through Cloudflare); a
 * failing check marks the deploy failed. The route returns a bare "ok", no data.
 */
export function isOriginAuthExempt(pathname: string): boolean {
  return pathname === "/api/health";
}

/** The configured secret, or null when the check is disabled. */
export function originAuthSecret(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/**
 * Timing-safe check of the header value: both sides are hashed to a fixed 32
 * bytes and compared without an early exit, so neither the content nor the
 * length of the secret leaks through response timing.
 */
export async function originAuthOk(secret: string, header: string | null): Promise<boolean> {
  if (header === null) return false;
  const [a, b] = await Promise.all([sha256(secret), sha256(header)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
