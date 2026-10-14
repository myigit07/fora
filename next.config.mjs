// 'unsafe-inline' on script-src/style-src is a documented tradeoff, not an
// oversight: next-themes injects a small inline <script> pre-hydration to set
// the theme class (avoiding a flash of the wrong theme), and several UI/
// animation libs here (Tailwind's compiled output, Framer Motion, Vanta,
// tsParticles) rely on inline styles. Tightening this to a per-request nonce
// is a larger follow-up, not part of this pass.
// React/Next dev mode needs eval() for HMR and source-mapped stack traces;
// production bundles never do, so 'unsafe-eval' is dev-only.
const isDev = process.env.NODE_ENV === "development";

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // sharp is a native addon (loads a platform .node that in turn depends on
  // sibling libvips DLLs). It must be require()d straight from node_modules,
  // never bundled — bundling relocates/rewrites the load so the native binary
  // can't find its sibling DLLs (Windows: ERR_DLOPEN_FAILED, error 127). Keeping
  // it external makes Next load it exactly the way plain Node does (which works).
  // Used by src/lib/contract/floor-plan.ts for contract floor-plan embedding.
  serverExternalPackages: ["sharp"],
  experimental: {
    serverActions: {
      // Server Actions default to a 1 MB body limit, and Next rejects an
      // oversize action POST with "Body exceeded Nmb limit" BEFORE the action
      // code (and its own size check) runs — surfacing as an uncaught 500, not a
      // friendly {error}. Several uploads go through Server Actions as multipart
      // FormData and are validated at up to 10 MB (apartment plan, customer
      // passport PDF, agent signature circular, contract .docx template — see
      // MAX_FILE_SIZE_BYTES / MAX_DOCX_SIZE_BYTES in src/lib/storage/validation.ts).
      // So this limit MUST exceed the largest allowed upload plus multipart
      // overhead; 12 MB covers the 10 MB cap with headroom. (Previously 3 MB,
      // which 500'd any 3–10 MB upload — e.g. a 7 MB Daire planı.)
      bodySizeLimit: "12mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "Content-Security-Policy", value: CSP },
          // The app must never be indexed (marketing site is a separate service).
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
