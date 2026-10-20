import "server-only";
import { prisma } from "@/lib/prisma";
import { errorSummary } from "@/lib/log-safe";

// audit_logs.ip_address keeps the full IP (security investigations). After
// AUDIT_IP_RETENTION_MONTHS it is masked in place — the row itself stays:
// IPv4 last octet → "x" (203.0.113.x), IPv6 → first three groups + ":x"
// (same shape as maskIp in src/lib/login-limits.ts).
//
// No scheduler exists, so it runs opportunistically from createAuditLog, at most
// once per MASK_EVERY_MS per process (a long-running instance still masks rows
// as they age; a fresh deploy masks on its first audit write). Idempotent: rows
// already masked are skipped, work is batched so one pass never holds a big lock.

export const AUDIT_IP_RETENTION_MONTHS = 12;
const MASK_EVERY_MS = 24 * 60 * 60 * 1000;
const BATCH = 5000;
const MAX_BATCHES = 20;

let lastRunAt = 0;
let running = false;

/** Masks IPs on audit rows older than the retention window. Returns rows changed. */
export async function maskExpiredAuditIps(now = new Date()): Promise<number> {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - AUDIT_IP_RETENTION_MONTHS);
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const n = await prisma.$executeRaw`
      UPDATE audit_logs SET ip_address = CASE
          WHEN position('.' in ip_address) > 0 THEN regexp_replace(ip_address, '\\.[0-9]+$', '.x')
          ELSE array_to_string((string_to_array(ip_address, ':'))[1:3], ':') || ':x'
        END
      WHERE id IN (
        SELECT id FROM audit_logs
        WHERE created_at < ${cutoff}
          AND ip_address IS NOT NULL
          AND ip_address NOT LIKE '%.x' AND ip_address NOT LIKE '%:x'
        LIMIT ${BATCH}
      )`;
    total += n;
    if (n < BATCH) break;
  }
  return total;
}

/** Fire-and-forget hook for createAuditLog: never throws, never blocks the write. */
export function maybeMaskExpiredAuditIps(): void {
  const now = Date.now();
  if (running || now - lastRunAt < MASK_EVERY_MS) return;
  lastRunAt = now;
  running = true;
  maskExpiredAuditIps()
    .catch((e) => console.error("[audit] eski IP maskeleme başarısız:", errorSummary(e)))
    .finally(() => {
      running = false;
    });
}
