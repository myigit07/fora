"use client";

import { motion, useReducedMotion } from "framer-motion";
import { EASE_OUT } from "@/lib/motion";

const TAGLINES = ["Her şey bir arada.", "Temiz.", "Şeffaf.", "Anlık."];

function Line({
  children,
  delay,
  className,
}: {
  children: React.ReactNode;
  delay: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.p
      className={className}
      initial={reduceMotion ? undefined : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.p>
  );
}

// The decorative WebGL hero (TubesBackground / neon-flow.tsx) was removed: the
// underlying threejs-components effect JIT-compiles shaders with `new Function`,
// which the production CSP (`script-src` without 'unsafe-eval') blocks. The page
// now uses a plain dark background (the `--background` token, #0a0a0a, the same
// dark tone as /login) so the transition between the two pages stays consistent.
// The lightweight text entrance below is CSS/transform only — no WebGL, no eval.
export function HakkindaClient() {
  return (
    <div className="relative flex h-screen w-full flex-col items-center justify-center gap-4 overflow-hidden bg-background px-4 text-center">
      <Line delay={0} className="font-heading text-6xl font-bold tracking-tight text-foreground sm:text-7xl md:text-8xl">
        FORA
      </Line>
      <Line delay={0.3} className="text-lg text-muted-foreground sm:text-xl">
        Mehmethan tarafından kuruldu.
      </Line>

      <div className="flex flex-col items-center gap-2">
        {TAGLINES.map((tagline, i) => (
          <Line key={tagline} delay={0.6 + i * 0.3} className="text-sm text-muted-foreground/80">
            {tagline}
          </Line>
        ))}
      </div>
    </div>
  );
}
