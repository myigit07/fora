"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * LightBeamSearchBar — the LightBeamButton treatment (rotating conic-gradient
 * beam, violet #8b5cf6 → cyan #06b6d4, exact reference colors) adapted to a
 * rounded-rect input shell. The beam spins via the shared `--gradient-angle`
 * @property pipeline (`.animate-border-spin` in globals.css) and is clipped to
 * the border ring with the same padding + `mask-composite: exclude` technique
 * the previous GlowingSearchBar used; a blurred copy provides the glow bleed,
 * hard-clipped by the wrapper's `clip-path` (filter blur otherwise paints past
 * `overflow-hidden` on composited layers). A static white/10 hairline keeps
 * the field readable where the beam segment isn't currently passing, and the
 * ambient violet glow strengthens on focus like the button does on hover.
 * Renders `children` (icon/input/spinner) in place — no query state of its own.
 */
export function LightBeamSearchBar({
  className,
  children,
  gradientColors = ["#8b5cf6", "#06b6d4", "#8b5cf6"],
}: {
  className?: string;
  children: ReactNode;
  gradientColors?: [string, string, string];
}) {
  const gradientString = `conic-gradient(from var(--gradient-angle), transparent 0%, ${gradientColors[0]} 40%, ${gradientColors[1]} 50%, transparent 60%, transparent 100%)`;

  const wrapperStyle = {
    "--border-width": "1px",
    clipPath: "inset(0 round var(--radius-lg))",
    padding: "var(--border-width)",
  } as React.CSSProperties;

  const beamStyle = {
    "--gradient-angle": "0deg",
    background: gradientString,
    mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
    WebkitMaskComposite: "xor",
    maskComposite: "exclude",
    padding: "var(--border-width)",
  } as React.CSSProperties;

  return (
    <div
      className={cn(
        "group/search relative isolate overflow-hidden rounded-lg transition-shadow duration-300",
        "shadow-[0_0_20px_-5px_rgba(139,92,246,0.3)] focus-within:shadow-[0_0_25px_-5px_rgba(139,92,246,0.5)]",
        className
      )}
      style={wrapperStyle}
    >
      {/* Static hairline so the field reads as bordered at rest */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-lg border border-white/10"
      />
      {/* Rotating beam ring */}
      <div
        aria-hidden="true"
        className="animate-border-spin pointer-events-none absolute inset-0 rounded-lg"
        style={beamStyle}
      />
      {/* Blurred glow copy of the beam */}
      <div
        aria-hidden="true"
        className="animate-border-spin pointer-events-none absolute inset-0 rounded-lg opacity-60 blur-md"
        style={beamStyle}
      />
      <div className="relative flex items-center gap-2 rounded-md bg-card px-3 py-1.5">
        {children}
      </div>
    </div>
  );
}
