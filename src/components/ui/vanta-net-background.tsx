"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function VantaNetBackground({ className }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let effect: { destroy: () => void } | null = null;
    let cancelled = false;

    Promise.all([import("three"), import("vanta/dist/vanta.net.min")]).then(
      ([THREE, { default: NET }]) => {
        if (cancelled || !containerRef.current) return;
        effect = NET({
          el: containerRef.current,
          THREE,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200.0,
          minWidth: 200.0,
          scale: 1.0,
          scaleMobile: 0.5,
          color: 0xffffff,
          backgroundColor: 0x0,
          points: 6.0,
          spacing: 12.0,
        });
      }
    );

    return () => {
      cancelled = true;
      effect?.destroy();
    };
  }, []);

  return <div ref={containerRef} className={cn("h-full w-full", className)} />;
}
