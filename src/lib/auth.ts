import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";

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
// enumerate registered emails by timing login responses.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("no-such-user-timing-guard", 10);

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
        checkRateLimit(`login:${email}`, { max: 5, windowMs: 15 * 60 * 1000 });

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });

        const isValidPassword = await bcrypt.compare(
          credentials.password,
          user?.passwordHash ?? DUMMY_PASSWORD_HASH
        );

        if (!user || !user.isActive || !isValidPassword) {
          return null;
        }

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
};
