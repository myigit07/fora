const buckets = new Map<string, { count: number; resetAt: number }>();

/**
 * In-memory sliding-window rate limiter, throws a Turkish error message when
 * the limit is exceeded (matches the {error} shape server actions return).
 * Resets on process restart and does not coordinate across instances — that's
 * acceptable for this app's single Railway service; swap for a shared store
 * (e.g. Redis) if it's ever horizontally scaled.
 */
export function checkRateLimit(
  key: string,
  { max, windowMs }: { max: number; windowMs: number }
): void {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  if (bucket.count >= max) {
    const retryAfterMinutes = Math.max(1, Math.ceil((bucket.resetAt - now) / 60_000));
    throw new Error(
      `Çok fazla istek gönderildi. Lütfen ${retryAfterMinutes} dakika sonra tekrar deneyin.`
    );
  }

  bucket.count += 1;
}
