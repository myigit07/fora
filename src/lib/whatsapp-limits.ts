import { prisma } from "@/lib/prisma";
import { istanbulDateKey } from "@/lib/date-range";
import { checkRateLimit, peekRateLimit, recordRateLimitHit } from "@/lib/rate-limit";

// Limits on the inbound WhatsApp webhook (cost + abuse), applied in this order:
//   1. MessageSid dedup (DB) — a Twilio retry or a replayed signed request never
//      runs twice. Claimed BEFORE any work, so an in-progress message counts too.
//   2. Per-number rate limit (in-memory, hourly) — also covers unknown numbers.
//   3. Per-company daily AI budget (DB, Istanbul day) — checked after access is
//      resolved, right before the AI call.
// A limit notice is sent at most once per window; further limited messages get an
// empty TwiML reply (Twilio charges for every reply).

export const WHATSAPP_LIMITS = {
  perNumberPerHour: 20,
  companyQuestionsPerDay: 200,
  sidRetentionDays: 180,
} as const;

export const WHATSAPP_RATE_LIMIT_MESSAGE =
  "Bu numaradan çok fazla mesaj gönderildi. Lütfen bir saat sonra tekrar deneyin.";
export const WHATSAPP_BUDGET_MESSAGE =
  "Şirketinizin bugünkü WhatsApp asistanı soru sınırı doldu. Yarın tekrar deneyebilirsiniz.";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const PRUNE_EVERY_MS = HOUR_MS;
let lastPruneAt = 0;

/** true = first time this MessageSid is seen (process it); false = duplicate. */
export async function claimMessageSid(messageSid: string): Promise<boolean> {
  const { count } = await prisma.whatsAppInboundMessage.createMany({
    data: [{ messageSid }],
    skipDuplicates: true,
  });
  const now = Date.now();
  if (now - lastPruneAt >= PRUNE_EVERY_MS) {
    lastPruneAt = now;
    await prisma.whatsAppInboundMessage.deleteMany({
      where: { createdAt: { lt: new Date(now - WHATSAPP_LIMITS.sidRetentionDays * DAY_MS) } },
    });
  }
  return count === 1;
}

export type LimitResult = { limited: false } | { limited: true; notify: boolean };

/** Counts one message for `phone`; limited after perNumberPerHour in the window. */
export function checkNumberRateLimit(phone: string): LimitResult {
  const key = `whatsapp:number:${phone}`;
  const limit = { max: WHATSAPP_LIMITS.perNumberPerHour, windowMs: HOUR_MS };
  const peek = peekRateLimit(key, limit);
  if (peek.limited) return { limited: true, notify: peek.firstBlock };
  recordRateLimitHit(key, limit);
  return { limited: false };
}

/**
 * Atomically counts one AI question for the company today; limited once the count
 * passes companyQuestionsPerDay. The budget notice goes once per number per day
 * (in-memory marker; a redeploy can at most repeat it once).
 */
export async function consumeCompanyDailyBudget(
  companyId: string,
  phone: string,
  now = new Date()
): Promise<LimitResult> {
  const day = istanbulDateKey(now);
  const { count } = await prisma.whatsAppDailyUsage.upsert({
    where: { companyId_day: { companyId, day } },
    create: { companyId, day, count: 1 },
    update: { count: { increment: 1 } },
    select: { count: true },
  });
  if (count <= WHATSAPP_LIMITS.companyQuestionsPerDay) return { limited: false };
  try {
    checkRateLimit(`whatsapp:budget-notice:${day}:${phone}`, { max: 1, windowMs: DAY_MS });
    return { limited: true, notify: true };
  } catch {
    return { limited: true, notify: false };
  }
}
