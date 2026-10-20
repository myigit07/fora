import "server-only";
import { cookies } from "next/headers";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "./admin-secret";

// Cookie-based admin session. The /admin panel has no per-user identity — it is
// gated solely by knowledge of ADMIN_SECRET, exchanged ONCE (POST login form,
// never the URL) for a signed HttpOnly cookie checked on every /admin
// route/action.
//
// Token = base64url(JSON {v, iat, exp, jti}) + "." + base64url(HMAC-SHA256 of the
// payload, keyed by ADMIN_SECRET). It never contains the secret. Every check
// verifies the signature, the absolute exp (server-side, not just cookie
// maxAge) and that the jti was not revoked by a logout (AdminSessionRevocation).
// Rotating ADMIN_SECRET still invalidates every outstanding token.

// __Host-: browser-enforced Secure + Path=/ + no Domain. Plain HTTP dev can't
// set Secure cookies, so dev uses an unprefixed name.
const IS_PROD = process.env.NODE_ENV === "production";
const ADMIN_COOKIE = IS_PROD ? "__Host-fora_admin" : "fora_admin_session";
export const ADMIN_SESSION_SECONDS = 60 * 60 * 8; // 8h, mirroring the app JWT maxAge.

type AdminTokenPayload = { v: 1; iat: number; exp: number; jti: string };

function sign(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

/** Builds a signed token (exported for tests). Times are unix seconds. */
export function createAdminToken(secret: string, now = Math.floor(Date.now() / 1000)) {
  const payload: AdminTokenPayload = { v: 1, iat: now, exp: now + ADMIN_SESSION_SECONDS, jti: randomUUID() };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { token: `${payloadB64}.${sign(payloadB64, secret)}`, payload };
}

/** Signature + exp check only (no revocation lookup). Null when invalid. */
export function verifyAdminToken(
  token: string | undefined,
  secret: string | undefined,
  now = Math.floor(Date.now() / 1000)
): AdminTokenPayload | null {
  if (!token || !secret) return null;
  const [payloadB64, sig, extra] = token.split(".");
  if (!payloadB64 || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(payloadB64, secret));
  const provided = Buffer.from(sig);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as AdminTokenPayload;
    if (p.v !== 1 || typeof p.jti !== "string" || !Number.isInteger(p.iat) || !Number.isInteger(p.exp)) return null;
    if (p.exp <= now || p.iat > now + 60 || p.exp - p.iat > ADMIN_SESSION_SECONDS) return null;
    return p;
  } catch {
    return null;
  }
}

async function currentToken(): Promise<AdminTokenPayload | null> {
  const store = await cookies();
  const payload = verifyAdminToken(store.get(ADMIN_COOKIE)?.value, process.env.ADMIN_SECRET);
  if (!payload) return null;
  const revoked = await prisma.adminSessionRevocation.findUnique({
    where: { jti: payload.jti },
    select: { jti: true },
  });
  return revoked ? null : payload;
}

/** True if the current request carries a valid, unexpired, unrevoked admin session. */
export async function hasAdminSession(): Promise<boolean> {
  return (await currentToken()) !== null;
}

/**
 * Validate a submitted secret and, if correct, establish the session cookie.
 * Returns false (setting nothing) on an invalid secret.
 */
export async function startAdminSession(providedSecret: string | null): Promise<boolean> {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || !isValidAdminSecret(providedSecret)) return false;
  const { token } = createAdminToken(secret);
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "strict",
    // "/" (not "/admin"): __Host- requires it, and the export route lives under
    // /api/admin/logs/export.
    path: "/",
    maxAge: ADMIN_SESSION_SECONDS,
  });
  return true;
}

/** Logout: revoke the token server-side (replay-proof), then clear the cookie. */
export async function endAdminSession(): Promise<void> {
  const payload = await currentToken();
  if (payload) {
    await prisma.adminSessionRevocation.upsert({
      where: { jti: payload.jti },
      create: { jti: payload.jti, expiresAt: new Date(payload.exp * 1000) },
      update: {},
    });
  }
  await prisma.adminSessionRevocation.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const store = await cookies();
  store.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}
