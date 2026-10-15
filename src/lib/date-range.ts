import { startOfDay, endOfDay } from "date-fns";

// Date filters in this app operate on values that are conceptually date-only
// (Sözleşme Tarihi, collection date) but are stored as the *instant* of local
// (Turkish) midnight (the DatePicker / react-day-picker emit a local-midnight
// Date, which Prisma stores as-is: 28.09 → 2026-09-27T21:00Z). Serializing such
// a Date with `toISOString().slice(0,10)` silently shifts the calendar day
// backwards, and a bare `new Date("2026-09-28")` is UTC midnight (= 03:00 in
// Turkey), which excludes the stored 28.09 value. These helpers make range
// filtering timezone-correct: the client emits the true start/end-of-local-day
// instants, the server trusts them, and a bare date-only param (WhatsApp bot,
// log filters, hand-crafted URL) is interpreted as a TURKISH calendar day.
//
// THE rule for "which calendar day" lives here (APP_TIME_ZONE); it does not
// depend on the server's TZ (Railway runs UTC unless TZ is set).

/** The app's business calendar. Every date-only value is a day in this zone. */
export const APP_TIME_ZONE = "Europe/Istanbul";

/** Start of the selected LOCAL day as a UTC ISO instant (for a range `from`). */
export function toRangeStartParam(d: Date): string {
  return startOfDay(d).toISOString();
}

/** End of the selected LOCAL day as a UTC ISO instant (for a range `to`). */
export function toRangeEndParam(d: Date): string {
  return endOfDay(d).toISOString();
}

/** LOCAL `YYYY-MM-DD` (no UTC day-shift) for date-only param consumers. */
export function toLocalDateParam(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const KEY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const OFFSET_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  timeZoneName: "longOffset",
});

/** "YYYY-MM-DD" — the Europe/Istanbul calendar day of an instant. */
export function istanbulDateKey(date: Date): string {
  return KEY_FMT.format(date); // en-CA → YYYY-MM-DD
}

/** Europe/Istanbul UTC offset (ms) at an instant — e.g. +3h ("GMT+03:00"). */
function istanbulOffsetMs(instant: Date): number {
  const name = OFFSET_FMT.formatToParts(instant).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!m) return 0;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return (m[1] === "-" ? -1 : 1) * minutes * 60_000;
}

/** First instant (00:00:00.000) of a Turkish calendar day `YYYY-MM-DD`. */
export function istanbulDayStart(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  // Offset at the approximate instant, re-checked once (DST-safe for old dates).
  let start = utcMidnight - istanbulOffsetMs(new Date(utcMidnight));
  start = utcMidnight - istanbulOffsetMs(new Date(start));
  return new Date(start);
}

/** Last instant (23:59:59.999) of a Turkish calendar day `YYYY-MM-DD`. */
export function istanbulDayEnd(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return new Date(istanbulDayStart(next).getTime() - 1);
}

/**
 * Parse a range `from` param. A full ISO instant (the normal client path) is
 * used verbatim; a bare `YYYY-MM-DD` is the START of that TURKISH day.
 */
export function parseRangeStart(s: string): Date {
  return DATE_ONLY.test(s) ? istanbulDayStart(s) : new Date(s);
}

/**
 * Parse a range `to` param. A full ISO instant is used verbatim; a bare
 * `YYYY-MM-DD` is the END of that TURKISH day, so same-day ranges are
 * inclusive instead of collapsing to start-of-day.
 */
export function parseRangeEnd(s: string): Date {
  return DATE_ONLY.test(s) ? istanbulDayEnd(s) : new Date(s);
}
