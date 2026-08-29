import { startOfDay, endOfDay } from "date-fns";

// Date filters in this app operate on values that are conceptually date-only
// (Sözleşme Tarihi, collection date) but are stored as the *instant* of local
// midnight (the DatePicker / react-day-picker emit a local-midnight Date, which
// Prisma stores as-is). Serializing such a Date with `toISOString().slice(0,10)`
// silently shifts the calendar day backwards for any positive UTC offset (e.g.
// Turkey, UTC+3: 28.08 local midnight -> "2026-08-27"), and comparing against a
// bare `new Date("2026-08-28")` (UTC start-of-day) then also excludes anything
// later that same day. These helpers make range filtering timezone-correct:
// the client emits the true start/end-of-local-day instants, the server trusts
// them, and a bare date-only param (hand-crafted URL) still expands inclusively.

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

/**
 * Parse a range `from` param. A full ISO instant (the normal client path) is
 * used verbatim; a bare `YYYY-MM-DD` expands to the start of that UTC day.
 */
export function parseRangeStart(s: string): Date {
  return new Date(DATE_ONLY.test(s) ? `${s}T00:00:00.000Z` : s);
}

/**
 * Parse a range `to` param. A full ISO instant is used verbatim; a bare
 * `YYYY-MM-DD` expands to the END of that UTC day so same-day ranges are
 * inclusive instead of collapsing to start-of-day.
 */
export function parseRangeEnd(s: string): Date {
  return new Date(DATE_ONLY.test(s) ? `${s}T23:59:59.999Z` : s);
}
