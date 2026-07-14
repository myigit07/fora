"use client";

import { motion, useReducedMotion } from "framer-motion";
import { AetherHero } from "@/components/ui/aether-hero";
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

export function HakkindaClient() {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Line delay={0} className="font-heading text-6xl font-bold tracking-tight text-foreground sm:text-7xl md:text-8xl">
        FORA
      </Line>
      <Line delay={0.3} className="text-lg text-muted-foreground sm:text-xl">
        Mehmethan tarafından kuruldu.
      </Line>

      {/* Breaks out of the centered/padded column so the shader canvas spans
          the full viewport width instead of shrink-wrapping to the text. */}
      <div className="relative left-1/2 w-screen -translate-x-1/2">
        <AetherHero
          title=""
          subtitle=""
          ctaLabel=""
          align="center"
          overlayGradient="transparent"
          height="400px"
        />
      </div>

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
