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
