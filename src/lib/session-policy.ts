// App session lifetime rules. Pure (no Prisma, no Node APIs) → used by both the
// edge proxy (src/proxy.ts, claims only) and getCurrentUser (src/lib/session.ts,
// claims + DB). Details: docs/architecture/auth.md.
//
// NextAuth v4 re-issues the JWT with a fresh exp on every /api/auth/session call
// (sliding), so a copied cookie could be kept alive forever. `authTime` (set once
// at login, never refreshed) bounds every session absolutely.

/** Idle lifetime: the JWT/cookie maxAge, extended by NextAuth on each refresh. */
export const SESSION_IDLE_SECONDS = 8 * 60 * 60;
/** Absolute lifetime from login, regardless of refreshes. */
export const SESSION_ABSOLUTE_SECONDS = 12 * 60 * 60;

export type SessionClaims = { sid: string; authTime: number; sv: number };

/**
 * The session claims of a decoded token, or null when the token must be rejected:
 * claims missing (token issued before these claims existed → one re-login), login
 * time in the future, or older than SESSION_ABSOLUTE_SECONDS.
 */
export function validSessionClaims(
  token: { sid?: unknown; authTime?: unknown; sv?: unknown } | null | undefined,
  now = Math.floor(Date.now() / 1000)
): SessionClaims | null {
  if (!token) return null;
  const { sid, authTime, sv } = token;
  if (typeof sid !== "string" || !sid) return null;
  if (typeof authTime !== "number" || !Number.isInteger(authTime)) return null;
  if (typeof sv !== "number" || !Number.isInteger(sv)) return null;
  if (authTime > now + 60 || now - authTime >= SESSION_ABSOLUTE_SECONDS) return null;
  return { sid, authTime, sv };
}
