"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const SPARKLE_COUNT = 6;

export function CollectionProgressBar({
  percent,
  className,
}: {
  percent: number;
  className?: string;
}) {
  // useState's lazy initializer (not useMemo) guarantees this random layout
  // is computed exactly once per mount — useMemo offers no such guarantee.
  const [sparkles] = useState(() =>
    Array.from({ length: SPARKLE_COUNT }, () => ({
      left: Math.random() * 90 + 3,
      top: Math.random() * 55 + 20,
      size: Math.random() * 2 + 2,
      duration: Math.random() * 2.5 + 2.5,
      delay: Math.random() * 4,
    }))
  );

  return (
    <div
      className={cn(
        "relative h-5 w-full overflow-hidden rounded-full border border-white/10 bg-white/5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)] backdrop-blur-sm",
        className
      )}
    >
      <div
        className="animate-glow-pulse relative h-full overflow-hidden rounded-full bg-gradient-to-r from-rose-400/60 via-amber-300/60 to-teal-400/60 transition-[width] duration-700 ease-out"
        style={{ width: `${percent}%` }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-white/15 to-transparent" />
        {sparkles.map((s, i) => (
          <span
            key={i}
            className="animate-sparkle absolute rounded-full bg-white shadow-[0_0_4px_1px_rgba(255,255,255,0.8)]"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animationDuration: `${s.duration}s`,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
