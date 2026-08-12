import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { isValidAdminSecret } from "./admin-secret";

// Cookie-based admin session. The /admin panel has no per-user identity — it is
// gated solely by knowledge of ADMIN_SECRET. Previously the secret travelled in
// the URL query string (?secret=…), which leaks it into server access logs,
// browser history and Referer headers. Instead we exchange the secret ONCE (via
// a POST login form) for a short-lived, signed, HttpOnly cookie and check that
// cookie on every /admin route/action.
//
// The cookie value is an HMAC of a constant marker keyed by ADMIN_SECRET, so it
// cannot be forged without the secret and never contains the secret itself.

const ADMIN_COOKIE = "fora_admin_session";
const SESSION_MARKER = "fora-admin-session-v1";
const MAX_AGE_SECONDS = 60 * 60 * 8; // 8h, mirroring the app JWT maxAge.

function expectedToken(): string | null {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update(SESSION_MARKER).digest("hex");
}

function tokensMatch(provided: string | undefined, expected: string | null): boolean {
  if (!expected || !provided || provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

/** True if the current request carries a valid admin session cookie. */
export async function hasAdminSession(): Promise<boolean> {
  const store = await cookies();
  const value = store.get(ADMIN_COOKIE)?.value;
  return tokensMatch(value, expectedToken());
}

/**
 * Validate a submitted secret and, if correct, establish the session cookie.
 * Returns false (setting nothing) on an invalid secret.
 */
export async function startAdminSession(providedSecret: string | null): Promise<boolean> {
  if (!isValidAdminSecret(providedSecret)) return false;
  const token = expectedToken();
  if (!token) return false;
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    // Scoped to "/" (not "/admin") so it is also sent to the export route under
    // /api/admin/logs/export. It is an HttpOnly HMAC token — harmless elsewhere.
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  return true;
}

/** Clear the admin session cookie (logout). */
export async function endAdminSession(): Promise<void> {
  const store = await cookies();
  store.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    // Scoped to "/" (not "/admin") so it is also sent to the export route under
    // /api/admin/logs/export. It is an HttpOnly HMAC token — harmless elsewhere.
    path: "/",
    maxAge: 0,
  });
}
