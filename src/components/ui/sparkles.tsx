"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";

type Sparkle = { left: string; top: string; size: number; delay: number };

/**
 * Small twinkling-particle field. Purely decorative — absolutely positioned,
 * non-interactive, reuses the existing `animate-sparkle` keyframe.
 */
export function Sparkles({
  count = 18,
  className,
}: {
  count?: number;
  className?: string;
}) {
  const sparkles = useMemo<Sparkle[]>(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${(i * 53) % 100}%`,
        top: `${(i * 37) % 100}%`,
        size: 2 + ((i * 7) % 3),
        delay: (i % 8) * 0.35,
      })),
    [count]
  );

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none relative h-16 w-full overflow-hidden", className)}
    >
      {sparkles.map((s, i) => (
        <span
          key={i}
          className="animate-sparkle absolute rounded-full bg-primary"
          style={{
            left: s.left,
            top: s.top,
            width: s.size,
            height: s.size,
            animationDelay: `${s.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
