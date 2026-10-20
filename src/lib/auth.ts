import "server-only";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/audit-log";
import { getClientIp } from "@/lib/client-ip";
import { blockingLoginLimit, loginLimits, recordLoginFailure, recordLoginSuccess } from "@/lib/login-limits";
import { BCRYPT_COST } from "@/lib/password-policy";
import { SESSION_ABSOLUTE_SECONDS, SESSION_IDLE_SECONDS } from "@/lib/session-policy";
import { errorSummary } from "@/lib/log-safe";
import { loadSessionUser, SessionRevokedError } from "@/lib/session";

// NextAuth silently falls back to a hash of public, non-secret config
// (sha256 of the URL + authOptions shape) when no secret is configured —
// trivially reconstructable by anyone with this source tree. Fail immediately
// instead of ever letting that fallback take effect for a multi-tenant app.
const NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET;
if (!NEXTAUTH_SECRET) {
  throw new Error(
    "NEXTAUTH_SECRET ortam değişkeni tanımlı değil. Uygulama bu değişken olmadan başlatılamaz."
  );
}

// Computed once at module load so authorize() always pays the same bcrypt
// cost whether or not the submitted email matches a user — otherwise the
// early-return-on-not-found path is measurably faster and lets an attacker
// enumerate registered emails by timing login responses. Same cost as new
// hashes; older cost-10 hashes are upgraded on their next successful login.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("no-such-user-timing-guard", BCRYPT_COST);

export const authOptions: NextAuthOptions = {
  secret: NEXTAUTH_SECRET,
  // 8 hours idle (one working day) rather than NextAuth's 30-day default. NextAuth
  // slides it on every /api/auth/session refresh, so the absolute bound is the
  // `authTime` claim (SESSION_ABSOLUTE_SECONDS, src/lib/session-policy.ts).
  // jwt.maxAge must be set too: without it the token minted at login carries a
  // 30-day `exp` (only the cookie expires after 8 h — a copied value outlives it).
  session: { strategy: "jwt", maxAge: SESSION_IDLE_SECONDS },
  jwt: { maxAge: SESSION_IDLE_SECONDS },
  pages: {
    signIn: "/login",
  },
  // No personal data in server logs (CLAUDE.md): only the code + errorSummary; a
  // rejected session refresh (SessionRevokedError) is expected and not logged.
  logger: {
    error(code, metadata) {
      const err = metadata instanceof Error ? metadata : (metadata as { error?: unknown })?.error;
      if (err instanceof SessionRevokedError || (err as Error | undefined)?.name === "SessionRevokedError") return;
      console.error(`[next-auth][error][${code}]`, errorSummary(err ?? metadata));
    },
  },
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "E-posta", type: "email" },
        password: { label: "Şifre", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const email = credentials.email.toLowerCase();
        const limits = loginLimits(email, await getClientIp());
        // Gate before any DB/bcrypt/audit work; a block is audited once per window,
        // so rejected attempts can't grow audit_logs without bound.
        const blocked = blockingLoginLimit(limits);
        if (blocked) {
          if (blocked.firstBlock) {
            await createAuditLog({
              userEmail: email,
              action: "LOGIN",
              entityType: "USER",
              metadata: { success: false, reason: "rate_limited", bucket: blocked.key.split(":")[0] },
            });
          }
          throw new Error(blocked.message);
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });

        const isValidPassword = await bcrypt.compare(
          credentials.password,
          user?.passwordHash ?? DUMMY_PASSWORD_HASH
        );

        if (!user || !user.isActive || !isValidPassword) {
          recordLoginFailure(limits);
          await createAuditLog({
            companyId: user?.companyId ?? null,
            userId: user?.id ?? null,
            userEmail: email,
            userRole: user?.role ?? null,
            action: "LOGIN",
            entityType: "USER",
            entityId: user?.id ?? null,
            metadata: {
              success: false,
              reason: !user ? "user_not_found" : !user.isActive ? "inactive" : "invalid_password",
            },
          });
          return null;
        }

        recordLoginSuccess(limits);
        // Transparent upgrade of hashes made with a lower cost (e.g. 10 → 12).
        if (bcrypt.getRounds(user.passwordHash) < BCRYPT_COST) {
          await prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await bcrypt.hash(credentials.password, BCRYPT_COST) },
          });
        }

        await createAuditLog({
          companyId: user.companyId,
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          action: "LOGIN",
          entityType: "USER",
          entityId: user.id,
          entityName: user.name,
          metadata: { success: true },
        });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          companyId: user.companyId,
          role: user.role,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      // Only at login. `sid` identifies this device's session (logout revokes it),
      // `authTime` is never refreshed (absolute lifetime), `sv` is checked against
      // users.session_version in getCurrentUser (src/lib/session.ts).
      if (user) {
        token.id = user.id;
        token.companyId = user.companyId;
        token.role = user.role;
        token.sid = randomUUID();
        token.authTime = Math.floor(Date.now() / 1000);
        token.sv = user.sessionVersion;
      } else if (!(await loadSessionUser(token))) {
        // Refresh of a revoked / expired / pre-claims token (/api/auth/session):
        // answer "no session" instead of the user's name, e-mail and role.
        throw new SessionRevokedError();
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id;
      session.user.companyId = token.companyId;
      session.user.role = token.role;
      return session;
    },
  },
  events: {
    async signOut({ token }) {
      // Ends ONLY this device's session (other devices stay logged in): the sid is
      // rejected until the session could not be valid anyway, then pruned here.
      if (token?.sid && token.id && typeof token.authTime === "number") {
        try {
          await prisma.userSessionRevocation.createMany({
            data: [
              {
                sid: token.sid,
                userId: token.id,
                expiresAt: new Date((token.authTime + SESSION_ABSOLUTE_SECONDS) * 1000),
              },
            ],
            skipDuplicates: true,
          });
          await prisma.userSessionRevocation.deleteMany({ where: { expiresAt: { lt: new Date() } } });
        } catch (e) {
          console.error("[auth] oturum kapatma kaydı yazılamadı:", errorSummary(e));
        }
      }
      await createAuditLog({
        companyId: token?.companyId ?? null,
        userId: token?.id ?? null,
        userEmail: token?.email ?? null,
        userRole: token?.role ?? null,
        action: "LOGOUT",
        entityType: "USER",
        entityId: token?.id ?? null,
        entityName: token?.name ?? null,
      });
    },
  },
};
