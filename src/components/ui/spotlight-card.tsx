"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Flat card wrapper with a cursor-tracking teal spotlight (the "GlowCard"
 * hover pattern) — distinct from the page-level ambient `Spotlight` glow.
 * Tracks the pointer to drive both a soft fill glow and a brightened border
 * ring right at the cursor position; purely presentational.
 */
export function SpotlightCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--y", `${e.clientY - rect.top}px`);
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      className={cn("group/spotlight glass-panel relative overflow-hidden", className)}
    >
      {/* fill glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/spotlight:opacity-100"
        style={{
          background:
            "radial-gradient(260px circle at var(--x, 50%) var(--y, 50%), color-mix(in oklch, var(--primary) 18%, transparent), transparent 70%)",
        }}
      />
      {/* border ring, brightened only near the cursor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/spotlight:opacity-100"
        style={{
          padding: 1,
          background:
            "radial-gradient(220px circle at var(--x, 50%) var(--y, 50%), var(--primary), transparent 70%)",
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
