import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/audit-log";
import { getClientIp } from "@/lib/client-ip";
import { blockingLoginLimit, loginLimits, recordLoginFailure, recordLoginSuccess } from "@/lib/login-limits";
import { BCRYPT_COST } from "@/lib/password-policy";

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
  // 8 hours (one working day) rather than NextAuth's 30-day default — bounds
  // how long a leaked/stale token stays valid for a finance app.
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: {
    signIn: "/login",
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
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.companyId = user.companyId;
        token.role = user.role;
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
