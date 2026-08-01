"use client";

import * as React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * LightBeamButton — rotating light-beam border pill, ported from the
 * user-provided reference (superdesign Variant A). A conic-gradient beam
 * (violet #8b5cf6 → cyan #06b6d4) spins around a 1px border layer via the
 * registered `--gradient-angle` @property (`.animate-border-spin` +
 * `@keyframes border-spin` in globals.css); an inset-[1px] dark fill keeps
 * the label readable, and hover reveals a radial shine + stronger glow.
 */
export interface LightBeamButtonProps
  extends Omit<HTMLMotionProps<"button">, "children"> {
  children?: React.ReactNode;
  gradientColors?: [string, string, string];
}

export const LightBeamButton = React.forwardRef<
  HTMLButtonElement,
  LightBeamButtonProps
>(
  (
    {
      children,
      className,
      gradientColors = ["#8b5cf6", "#06b6d4", "#8b5cf6"],
      ...props
    },
    ref
  ) => {
    const gradientString = `conic-gradient(from var(--gradient-angle), transparent 0%, ${gradientColors[0]} 40%, ${gradientColors[1]} 50%, transparent 60%, transparent 100%)`;

    return (
      <motion.button
        ref={ref}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className={cn(
          "group relative isolate flex cursor-pointer items-center justify-center overflow-hidden rounded-full bg-neutral-950 text-sm font-medium text-white transition-all hover:bg-neutral-900 disabled:pointer-events-none disabled:opacity-60",
          "shadow-[0_0_20px_-5px_rgba(139,92,246,0.3)] hover:shadow-[0_0_25px_-5px_rgba(139,92,246,0.5)]",
          className
        )}
        {...props}
      >
        <span className="relative z-10 flex items-center gap-1.5">{children}</span>

        {/* Gradient border simulation — the rotating beam */}
        <div
          aria-hidden
          className="animate-border-spin absolute inset-0 -z-10 rounded-full p-[1px]"
          style={
            {
              "--gradient-angle": "0deg",
              background: gradientString,
            } as React.CSSProperties
          }
        />

        {/* Inner background (keeps text readable) */}
        <div
          aria-hidden
          className="absolute inset-[1px] -z-10 rounded-full bg-neutral-950"
        />

        {/* Hover shine overlay */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_0%,rgba(139,92,246,0.15)_0%,transparent_60%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        />
      </motion.button>
    );
  }
);
LightBeamButton.displayName = "LightBeamButton";
