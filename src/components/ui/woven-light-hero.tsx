"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Layered, mostly-static light-beam decorative visual for hero panels.
 * Purely decorative — absolutely positioned, non-interactive.
 */
export function WovenLightHero({ className }: { className?: string }) {
  const reduceMotion = useReducedMotion();

  const beams = [
    { rotate: -18, top: "8%", left: "-10%", width: "70%", opacity: 0.16 },
    { rotate: 12, top: "35%", left: "10%", width: "85%", opacity: 0.1 },
    { rotate: -6, top: "62%", left: "-5%", width: "75%", opacity: 0.12 },
  ];

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      {beams.map((beam, i) => (
        <motion.div
          key={i}
          className="absolute h-px"
          style={{
            top: beam.top,
            left: beam.left,
            width: beam.width,
            rotate: beam.rotate,
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklch, var(--primary) 70%, transparent), transparent)",
            opacity: beam.opacity,
          }}
          animate={reduceMotion ? undefined : { opacity: [beam.opacity, beam.opacity * 1.8, beam.opacity] }}
          transition={{ duration: 8 + i * 2, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}
