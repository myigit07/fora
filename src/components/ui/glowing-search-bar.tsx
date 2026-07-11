"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Presentational shell with a "Multiple Shine Border" effect, ported from
 * https://animation-svelte.vercel.app/magic/shine-border: an absolutely
 * positioned overlay holds a multi-stop radial gradient (the reference demo's
 * exact colors, #FF057A / #0883FF — not the app's theme tokens) that sweeps
 * diagonally via an animated `background-position`, clipped to just the
 * border ring by a CSS mask (`padding` + `mask-composite: exclude`) so only
 * the outline shines, never the fill. The blurred glow copy is the part that
 * bleeds past the bar's rounded corners under `overflow-hidden` alone (filter
 * blur paints outside the element's box in a way overflow clipping doesn't
 * reliably catch), so the wrapper also gets an explicit `clip-path: inset(...
 * round ...)` matching its own radius to hard-clip the composited result.
 * Runs continuously (not gated on hover/focus) so the border stays visible
 * at rest. Renders `children` (icon/input/etc.) in place of the shine
 * layers — no query state of its own.
 *
 * The ring only reads as a *border* because the wrapper itself reserves
 * `padding: var(--border-width)` — that's what pushes the opaque content
 * fill inward, leaving the masked ring visible in the gap. Without that
 * wrapper padding, the content div (which fills edge-to-edge) paints over
 * the ring completely and no amount of increasing --border-width shows up.
 */
export function GlowingSearchBar({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const wrapperStyle = {
    "--border-width": "2px",
    clipPath: "inset(0 round var(--radius-lg))",
    padding: "var(--border-width)",
  } as React.CSSProperties;

  const shineStyle = {
    "--duration": "7s",
    backgroundImage: "radial-gradient(transparent, transparent, #FF057A, #0883FF, transparent, transparent)",
    backgroundSize: "300% 300%",
    mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    maskComposite: "exclude",
    padding: "var(--border-width)",
  } as React.CSSProperties;

  return (
    <div
      className={cn("group/search relative isolate overflow-hidden rounded-lg", className)}
      style={wrapperStyle}
    >
      <div
        aria-hidden="true"
        className="animate-shine pointer-events-none absolute inset-0 rounded-lg opacity-100"
        style={shineStyle}
      />
      <div
        aria-hidden="true"
        className="animate-shine pointer-events-none absolute inset-0 rounded-lg opacity-60 blur-md"
        style={shineStyle}
      />
      <div className="relative flex items-center gap-2 rounded-md bg-card px-3 py-1.5">
        {children}
      </div>
    </div>
  );
}
