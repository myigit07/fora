import { NextResponse } from "next/server";
import { errorSummary } from "@/lib/log-safe";

// Process-wide limit on concurrent @react-pdf renders (CPU + memory heavy, and
// largely synchronous on the event loop). Every PDF route acquires a slot; a
// request waits briefly for one and otherwise gets a clean 503 instead of piling
// more renders onto the shared process. Per-process (single Railway instance).
export const MAX_CONCURRENT_PDF_RENDERS = 2;
const MAX_WAITING = 6;
const WAIT_MS = 5_000;

let active = 0;
const waiting: Array<(ok: boolean) => void> = [];

function release(): void {
  const next = waiting.shift();
  if (next) next(true); // hand the slot straight to the next waiter
  else active -= 1;
}

/** Resolves to a release function, or null when no slot freed up in time. */
export function acquirePdfRenderSlot(waitMs = WAIT_MS): Promise<(() => void) | null> {
  if (active < MAX_CONCURRENT_PDF_RENDERS) {
    active += 1;
    return Promise.resolve(once(release));
  }
  if (waiting.length >= MAX_WAITING) return Promise.resolve(null);
  return new Promise((resolve) => {
    const entry = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok ? once(release) : null);
    };
    const timer = setTimeout(() => {
      const i = waiting.indexOf(entry);
      if (i >= 0) waiting.splice(i, 1);
      entry(false);
    }, waitMs);
    waiting.push(entry);
  });
}

function once(fn: () => void): () => void {
  let done = false;
  return () => {
    if (!done) {
      done = true;
      fn();
    }
  };
}

export function pdfBusyResponse(): NextResponse {
  return new NextResponse("PDF oluşturma şu an yoğun. Lütfen birkaç saniye sonra tekrar deneyin.", {
    status: 503,
    headers: { "Retry-After": "5", "Cache-Control": "no-store" },
  });
}

export const PDF_RENDER_FAILED_MESSAGE = "PDF oluşturulamadı, lütfen daha az veriyle tekrar deneyin.";

/**
 * Runs `render` inside a slot. Returns the 503 response when busy, and a clean
 * Turkish 500 (logged with errorSummary — never the message, which can carry
 * document text) when @react-pdf throws, instead of an empty error response.
 */
export async function withPdfRenderSlot<T>(render: () => Promise<T>): Promise<T | NextResponse> {
  const releaseSlot = await acquirePdfRenderSlot();
  if (!releaseSlot) return pdfBusyResponse();
  try {
    return await render();
  } catch (e) {
    console.error("[pdf] render failed", errorSummary(e));
    return new NextResponse(PDF_RENDER_FAILED_MESSAGE, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } finally {
    releaseSlot();
  }
}
