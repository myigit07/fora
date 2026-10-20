import "server-only";
import { cookies, headers } from "next/headers";
import { getToken, type JWT } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { validSessionClaims } from "@/lib/session-policy";

// The JWT only carries isActive/role as of login time. Re-verifying against
// the DB on every call means a deactivation or role change (via /admin) takes
// effect immediately instead of waiting out the token's maxAge.
//
// Session revocation (docs/architecture/auth.md) is folded into that same single
// query: the token must carry valid session claims (absolute lifetime,
// src/lib/session-policy.ts), its `sv` must equal users.session_version
// (password change / deactivation / "Tüm oturumları sonlandır" end every device)
// and its `sid` must not be in user_session_revocations (logout on this device).
export async function getCurrentUser() {
  const token = await getToken({
    req: { cookies: await cookies(), headers: await headers() } as unknown as Parameters<
      typeof getToken
    >[0]["req"],
    secret: process.env.NEXTAUTH_SECRET,
  });
  return loadSessionUser(token);
}

/**
 * Thrown from the NextAuth jwt callback when /api/auth/session is asked to refresh
 * a token that loadSessionUser rejects: NextAuth then answers `{}` (no session)
 * and clears the cookie instead of echoing name/e-mail/role. Not an error — the
 * auth logger (src/lib/auth.ts) drops it silently.
 */
export class SessionRevokedError extends Error {
  name = "SessionRevokedError";
}

/** The user a decoded app JWT stands for, or null when the session is not valid. */
export async function loadSessionUser(token: JWT | null) {
  const claims = validSessionClaims(token);
  if (!token?.id || !claims) {
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: {
      id: token.id,
      isActive: true,
      sessionVersion: claims.sv,
      sessionRevocations: { none: { sid: claims.sid } },
    },
    select: { id: true, name: true, email: true, companyId: true, role: true },
  });
  if (!dbUser) {
    return null;
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    companyId: dbUser.companyId,
    role: dbUser.role,
  };
}
