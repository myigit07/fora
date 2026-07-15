import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

const PUBLIC_PATHS = ["/login", "/setup"];
const SATIS_HOME = "/musteri-fisi";
const MUSTERI_FISI_API = /^\/api\/satislar\/[^/]+\/musteri-fisi$/;

function isPublicPath(pathname: string) {
  return (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    pathname.startsWith("/api/auth") ||
    // Twilio webhook — has no NextAuth session; authenticated via its own
    // X-Twilio-Signature check in src/app/api/whatsapp/route.ts.
    pathname.startsWith("/api/whatsapp")
  );
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // /admin (page) and /api/admin (e.g. the logs export route) are a standalone
  // ops panel gated by its own ADMIN_SECRET query param (see
  // src/app/admin/page.tsx, src/lib/admin-secret.ts) — not tied to a
  // company/user session at all.
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/api/admin/")
  ) {
    return NextResponse.next();
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  if (isPublicPath(pathname)) {
    if (token && (pathname === "/login" || pathname === "/setup")) {
      // A deactivated (revoked) session must not bounce back home here —
      // without this check, getCurrentUser()'s DB-verified rejection would
      // send the page to /login (see requireUserPage in guards.ts) only for
      // this branch to immediately redirect it right back, since the JWT
      // itself stays structurally valid until it expires. Only bounce away
      // from /login when the account is still active.
      const dbUser = await prisma.user.findUnique({
        where: { id: token.id },
        select: { isActive: true },
      });
      if (dbUser?.isActive) {
        const home = token.role === "SATIS" ? SATIS_HOME : "/";
        return NextResponse.redirect(new URL(home, req.url));
      }
    }
    return NextResponse.next();
  }

  if (!token) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (
    token.role === "SATIS" &&
    !pathname.startsWith(SATIS_HOME) &&
    !MUSTERI_FISI_API.test(pathname)
  ) {
    return NextResponse.redirect(new URL(SATIS_HOME, req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|fora-logo.png|icon.png).*)",
  ],
};
