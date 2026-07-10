"use client";

import { useId } from "react";
import { motion, useAnimation, useReducedMotion } from "framer-motion";
import { Particles, ParticlesProvider } from "@tsparticles/react";
import type { Container } from "@tsparticles/engine";
import { loadSlim } from "@tsparticles/slim";
import { cn } from "@/lib/utils";

/**
 * Real tsParticles-backed sparkle field (Aceternity "SparklesCore" pattern),
 * tuned to FORA's teal accent. Purely decorative — non-interactive, respects
 * prefers-reduced-motion by rendering a static frame.
 */
export function Sparkles({
  className,
  background = "transparent",
  particleColor = "#4dbfa8",
  minSize = 0.6,
  maxSize = 1.4,
  particleDensity = 90,
  speed = 1,
}: {
  className?: string;
  background?: string;
  particleColor?: string;
  minSize?: number;
  maxSize?: number;
  particleDensity?: number;
  speed?: number;
}) {
  const reduceMotion = useReducedMotion();
  const controls = useAnimation();
  const generatedId = useId();

  async function particlesLoaded(container?: Container) {
    if (container) {
      controls.start({ opacity: 1, transition: { duration: 1 } });
    }
  }

  return (
    <motion.div
      animate={controls}
      className={cn("h-16 w-full opacity-0", className)}
    >
      <ParticlesProvider init={loadSlim}>
        <Particles
          id={generatedId}
          className="h-full w-full"
          particlesLoaded={particlesLoaded}
          options={{
            background: { color: { value: background } },
            fullScreen: { enable: false },
            fpsLimit: 120,
            interactivity: {
              events: { onClick: { enable: false }, onHover: { enable: false }, resize: true },
            },
            particles: {
              color: { value: particleColor },
              move: {
                enable: !reduceMotion,
                speed: { min: 0, max: speed },
                direction: "none",
                random: true,
                straight: false,
                outModes: { default: "out" },
              },
              number: {
                density: { enable: true, width: 400, height: 400 },
                value: particleDensity,
              },
              opacity: {
                value: { min: 0.1, max: 1 },
                animation: reduceMotion
                  ? undefined
                  : { enable: true, speed: speed, sync: false, startValue: "random", mode: "auto" },
              },
              size: { value: { min: minSize, max: maxSize } },
            },
            detectRetina: true,
          }}
        />
      </ParticlesProvider>
    </motion.div>
  );
}
