"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const SPARKLE_COUNT = 6;

type Sparkle = {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
};

export function CollectionProgressBar({
  percent,
  className,
}: {
  percent: number;
  className?: string;
}) {
  // Sparkle positions are random, so they MUST be generated on the client only.
  // Computing them during render (even via a useState lazy initializer) runs
  // once on the server and again on the client with different values, which
  // hydration then flags as a mismatch. Starting empty keeps the server HTML and
  // the first client render identical; the effect fills the decorative sparkles
  // in a tick later (it never runs during SSR).
  const [sparkles, setSparkles] = useState<Sparkle[]>([]);

  useEffect(() => {
    // One-shot client-only randomisation on mount — the same escape hatch the
    // DatePicker uses; a render-time computation can't express "client only".
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSparkles(
      Array.from({ length: SPARKLE_COUNT }, () => ({
        left: Math.random() * 90 + 3,
        top: Math.random() * 55 + 20,
        size: Math.random() * 2 + 2,
        duration: Math.random() * 2.5 + 2.5,
        delay: Math.random() * 4,
      }))
    );
  }, []);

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
