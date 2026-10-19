import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { validSessionClaims } from "@/lib/session-policy";
import { can, homeFor, pagePermissionFor } from "@/lib/permissions";

// IMPORTANT: middleware/proxy runs in a constrained (Edge-bundled) runtime.
// Never import Prisma (or anything pulling in native modules / import.meta.url)
// here — Turbopack fails to bundle it ("could not convert import.meta.url to
// filepath") and it can't run at the edge anyway. Only JWT-shape checks belong
// here (getToken uses jose, which is edge-safe). Any DB-verified check (e.g.
// isActive) lives in Server Components / guards (getCurrentUser re-fetches the
// user on every call — see src/lib/session.ts). src/lib/permissions.ts is a pure
// module (type-only Prisma import), so it is edge-safe.

const PUBLIC_PATHS = ["/login"];

function isPublicPath(pathname: string) {
  return (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    pathname.startsWith("/api/auth") ||
    // Platform healthcheck endpoint — must be reachable without a session so
    // Railway's probe gets a 200 (see src/app/api/health/route.ts). The root
    // path `/` redirects unauthenticated traffic, so it can't serve as the
    // healthcheck target.
    pathname === "/api/health" ||
    // Crawlers fetch robots.txt without a session; it must answer 200
    // (Disallow: /, src/app/robots.ts) instead of redirecting to /login.
    pathname === "/robots.txt" ||
    // Twilio webhook — has no NextAuth session; authenticated via its own
    // X-Twilio-Signature check in src/app/api/whatsapp/route.ts.
    pathname.startsWith("/api/whatsapp")
  );
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // /admin (page) and /api/admin (e.g. the logs export route) are a standalone
  // ops panel gated by its own admin session cookie (POST login at /admin/login;
  // see src/lib/admin-session.ts) — not tied to a company/user session at all.
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/api/admin/")
  ) {
    return NextResponse.next();
  }

  // Public paths pass through. Bouncing an already-logged-in user away from
  // /login is handled in the login page via getCurrentUser (a DB-verified check,
  // so a deactivated account stays on /login instead of looping) — NOT here,
  // because a DB call is not allowed in the middleware runtime.
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // Claims only (no DB here): a token without session claims (issued before they
  // existed) or past the absolute lifetime is treated as no session. Logout /
  // session-version revocation is enforced by getCurrentUser (DB).
  if (!token || !validSessionClaims(token)) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Early redirect from the permission map (edge defense-in-depth): a page the
  // role can't open → the role's home. The JWT role is the role at login; the
  // authoritative checks are each page's requirePermissionPage and the
  // action/route guards (fresh role from the DB). This only skips a wasted render.
  const required = pagePermissionFor(pathname);
  const role = typeof token.role === "string" ? token.role : undefined;
  if (required && !can(role, required)) {
    return NextResponse.redirect(new URL(homeFor(role), req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|fora-logo.png|icon.png).*)",
  ],
};
