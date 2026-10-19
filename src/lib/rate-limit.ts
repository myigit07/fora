import { UserError } from "@/lib/user-error";
type Bucket = { count: number; resetAt: number; blockLogged: boolean };
type Limit = { max: number; windowMs: number };

const buckets = new Map<string, Bucket>();

// Memory bound: expired buckets are swept periodically, and if the map is still
// over MAX_BUCKETS the oldest entries (Map insertion order) are evicted.
const MAX_BUCKETS = 10_000;
const SWEEP_EVERY = 500;
let opsSinceSweep = 0;

function sweep(now: number): void {
  for (const [key, b] of buckets) if (now >= b.resetAt) buckets.delete(key);
  for (const key of buckets.keys()) {
    if (buckets.size <= MAX_BUCKETS) break;
    buckets.delete(key);
  }
}

function liveBucket(key: string, now: number): Bucket | undefined {
  if (++opsSinceSweep >= SWEEP_EVERY || buckets.size > MAX_BUCKETS) {
    opsSinceSweep = 0;
    sweep(now);
  }
  const b = buckets.get(key);
  if (b && now >= b.resetAt) {
    buckets.delete(key);
    return undefined;
  }
  return b;
}

function retryMessage(resetAt: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((resetAt - now) / 60_000));
  return `Çok fazla istek gönderildi. Lütfen ${minutes} dakika sonra tekrar deneyin.`;
}

/**
 * In-memory fixed-window rate limiter. Per-process: it resets on every redeploy/
 * restart and is not shared across instances — acceptable for this app's single
 * Railway instance; move to a shared store (e.g. Redis) before scaling out.
 *
 * Counts every call; throws a Turkish error message once `max` is exceeded
 * (matches the {error} shape server actions return).
 */
export function checkRateLimit(key: string, { max, windowMs }: Limit): void {
  const now = Date.now();
  const bucket = liveBucket(key, now);
  if (!bucket) {
    buckets.set(key, { count: 1, resetAt: now + windowMs, blockLogged: false });
    return;
  }
  if (bucket.count >= max) throw new UserError(retryMessage(bucket.resetAt, now));
  bucket.count += 1;
}

/**
 * Read-only check for "count only failures" limits (login). `firstBlock` is true
 * only on the first blocked call of a window, so callers can log a block once
 * instead of once per rejected attempt.
 */
export function peekRateLimit(
  key: string,
  { max }: Limit
): { limited: false } | { limited: true; message: string; firstBlock: boolean } {
  const now = Date.now();
  const bucket = liveBucket(key, now);
  if (!bucket || bucket.count < max) return { limited: false };
  const firstBlock = !bucket.blockLogged;
  bucket.blockLogged = true;
  return { limited: true, message: retryMessage(bucket.resetAt, now), firstBlock };
}

/** Counts one failure toward `key` (pairs with peekRateLimit). */
export function recordRateLimitHit(key: string, { windowMs }: Limit): void {
  const now = Date.now();
  const bucket = liveBucket(key, now);
  if (!bucket) buckets.set(key, { count: 1, resetAt: now + windowMs, blockLogged: false });
  else bucket.count += 1;
}

export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

/** Test hook: number of live buckets (after a sweep). */
export function rateLimitBucketCount(): number {
  sweep(Date.now());
  return buckets.size;
}
