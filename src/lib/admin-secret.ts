import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Shared ADMIN_SECRET check for every /admin route/action — constant-time
 * comparison (via a length pre-check that's a plain property read, not a
 * comparison loop, so it doesn't reintroduce a content-timing side channel).
 */
export function isValidAdminSecret(provided: string | null | undefined): boolean {
  const expected = process.env.ADMIN_SECRET;
  if (!expected || !provided || provided.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}
