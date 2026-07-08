import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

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

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // /admin is a standalone ops panel gated by its own ADMIN_SECRET query param
  // (see src/app/admin/page.tsx) — it isn't tied to a company/user session at all.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return NextResponse.next();
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  if (isPublicPath(pathname)) {
    if (token && (pathname === "/login" || pathname === "/setup")) {
      const home = token.role === "SATIS" ? SATIS_HOME : "/";
      return NextResponse.redirect(new URL(home, req.url));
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

// /uploads/* (company logos, see uploadCompanyLogo in tanimlar/firma-ayarlari/actions.ts)
// is public/static content meant to be shown on customer-facing documents — it must stay
// reachable without a session, same as fora-logo.png below.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|fora-logo.png|icon.png|uploads/).*)",
  ],
};
