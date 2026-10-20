"use client";

import { z } from "zod";

// zod v4 probes `new Function("")` once to decide whether to JIT-compile object
// parsers. The app's CSP has no 'unsafe-eval', so the probe is blocked (zod then
// falls back to normal parsing) but the browser still reports a script-src
// violation on every page. jitless skips the probe; parsing is unchanged.
// Rendered once in the root layout so it runs before any client-side parse.
z.config({ jitless: true });

export function ZodJitless() {
  return null;
}
