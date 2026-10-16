// Dedicated, unauthenticated healthcheck endpoint for Railway (and any uptime
// probe). Deliberately does NO auth, NO DB, NO session work — it must return a
// fast, dependency-free 200 so the platform healthcheck never depends on the
// auth-gated root path (`/`), which redirects unauthenticated traffic to
// /login and therefore can't return 200 to a probe.
//
// The Railway service setting `healthcheckPath` points here. Exempted from the auth
// middleware in src/proxy.ts (isPublicPath) so it isn't redirected.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return new Response("ok", {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
