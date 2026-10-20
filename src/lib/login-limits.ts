import { clearRateLimit, peekRateLimit, recordRateLimitHit } from "@/lib/rate-limit";

const MIN = 60 * 1000;

// Failed-login buckets (only failures count; checked BEFORE any DB/bcrypt/audit work):
// - per IP: password spraying across many emails from one address;
// - per email+IP: guessing one account from one address — a success clears it, and
//   it only blocks that address, so a third party can't lock the real user out;
// - per email (any IP): distributed guessing of one account; set high so that
//   locking someone out requires many source addresses.
export function loginLimits(email: string, ip: string | null) {
  const addr = ip ?? "unknown";
  return [
    { key: `login-ip:${addr}`, max: 30, windowMs: 15 * MIN },
    { key: `login-email-ip:${email}|${addr}`, max: 5, windowMs: 15 * MIN },
    { key: `login-email:${email}`, max: 50, windowMs: 60 * MIN },
  ] as const;
}

type LoginLimits = ReturnType<typeof loginLimits>;

/** First bucket that is currently blocking, if any. */
export function blockingLoginLimit(limits: LoginLimits) {
  for (const l of limits) {
    const r = peekRateLimit(l.key, l);
    if (r.limited) return { key: l.key, message: r.message, firstBlock: r.firstBlock };
  }
  return null;
}

export function recordLoginFailure(limits: LoginLimits): void {
  for (const l of limits) recordRateLimitHit(l.key, l);
}

/** A successful login forgives this address's failures for that email. */
export function recordLoginSuccess(limits: LoginLimits): void {
  clearRateLimit(limits[1].key);
}

// /admin has ONE legitimate operator, so its failed-secret limits are much
// stricter: per IP 5 / 15 min, and across all IPs 20 / hour (a distributed guess
// can lock the panel for an hour — acceptable for an ops-only surface).
export function adminLoginLimits(ip: string | null) {
  return [
    { key: `admin-login-ip:${ip ?? "unknown"}`, max: 5, windowMs: 15 * MIN },
    { key: "admin-login-all", max: 20, windowMs: 60 * MIN },
  ] as const;
}

type AnyLimits = readonly { key: string; max: number; windowMs: number }[];

/** First currently-blocking bucket of any limit list. */
export function blockingLimit(limits: AnyLimits) {
  for (const l of limits) {
    const r = peekRateLimit(l.key, l);
    if (r.limited) return { key: l.key, message: r.message, firstBlock: r.firstBlock };
  }
  return null;
}

export function recordFailure(limits: AnyLimits): void {
  for (const l of limits) recordRateLimitHit(l.key, l);
}

/** "203.0.113.7" → "203.0.113.x"; IPv6 keeps the first 3 groups. For logs/metadata. */
export function maskIp(ip: string | null): string | null {
  if (!ip) return null;
  if (ip.includes(".")) return ip.replace(/\.\d+$/, ".x");
  return ip.split(":").slice(0, 3).join(":") + ":x";
}
