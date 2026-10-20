// Content-Security-Policy for the app. Pure (no Node APIs, no Prisma) → used by
// src/proxy.ts, which builds a fresh nonce per request. Next reads the nonce from
// the request's CSP header and puts it on its own scripts; our few inline
// scripts read it via getCspNonce (src/lib/csp-nonce.ts).
//
// - script-src: nonce + 'strict-dynamic' (chunks loaded by a nonced script are
//   allowed), no 'unsafe-inline'. 'self' / 'unsafe-inline' are fallbacks only
//   for browsers without CSP3 (ignored when a nonce / strict-dynamic is present).
//   'unsafe-eval' only in dev (HMR). The three.js optional eval on /login and
//   /hakkinda is deliberately NOT allowed — it is blocked and harmless.
// - style-src keeps 'unsafe-inline': React `style={…}` attributes (Framer Motion,
//   Vanta, tsParticles, Radix positioning, Recharts) are inline styles, and a
//   nonce cannot cover style ATTRIBUTES. Adding a nonce here would also disable
//   'unsafe-inline', so there is none.
// - img-src: own origin, data: (logo, chart capture), blob:, and the R2 host for
//   presigned customer photos / floor plans (sensitive files are redirects, not
//   <img>).

export type CspMode = "enforce" | "report-only";

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** https origins (bucket subdomains included) a presigned R2 URL can point at. */
export function r2ImageSources(env: {
  R2_ENDPOINT?: string;
  R2_ACCOUNT_ID?: string;
}): string[] {
  let host: string | null = null;
  try {
    if (env.R2_ENDPOINT) host = new URL(env.R2_ENDPOINT).host;
  } catch {
    host = null;
  }
  if (!host && env.R2_ACCOUNT_ID) host = `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return [];
  // Bucket subdomains (virtual-hosted presigned URLs) only for a DNS name, not an IP.
  if (/^[\d.]+(:\d+)?$/.test(host)) return [`https://${host}`];
  return [`https://${host}`, `https://*.${host}`];
}

export function buildCsp(opts: {
  nonce: string;
  isDev: boolean;
  mode: CspMode;
  imgSources: readonly string[];
}): string {
  const { nonce, isDev, mode, imgSources } = opts;
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...imgSources].join(" "),
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    // Ignored (with a console warning) in a Report-Only policy, so only enforced;
    // never in dev (plain-HTTP localhost).
    ...(mode === "enforce" && !isDev ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

