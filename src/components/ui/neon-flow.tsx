"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface TubesBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  // Kept for API compatibility with the former WebGL version (was: click to
  // recolor the tubes). The CSS version animates on its own, so this is a no-op.
  enableClickInteraction?: boolean;
}

// Pure-CSS replacement for the former `threejs-components` "tubes" WebGL effect.
// That library called `new Function(...)` at runtime, which the app's CSP
// (`script-src` without 'unsafe-eval' in production) blocks — surfacing as the
// repeating "Content Security Policy blocks the use of eval" console error. The
// effect is purely decorative, so rather than weakening the CSP it's replaced
// here with an animated multi-colour aurora built from blurred gradient blobs.
// Same vibrant, moving, neon feel; no eval, no WebGL, no third-party runtime code.
export function TubesBackground({ children, className }: TubesBackgroundProps) {
  return (
    <div
      className={cn(
        "relative h-full min-h-[400px] w-full overflow-hidden bg-[#05060a]",
        className
      )}
    >
      <style>{`
        @keyframes fora-aurora-a {
          0%   { transform: translate3d(-10%, -8%, 0) rotate(0deg) scale(1.1); }
          50%  { transform: translate3d(12%, 6%, 0) rotate(24deg) scale(1.35); }
          100% { transform: translate3d(-10%, -8%, 0) rotate(0deg) scale(1.1); }
        }
        @keyframes fora-aurora-b {
          0%   { transform: translate3d(10%, 10%, 0) rotate(0deg) scale(1.2); }
          50%  { transform: translate3d(-12%, -6%, 0) rotate(-30deg) scale(1.45); }
          100% { transform: translate3d(10%, 10%, 0) rotate(0deg) scale(1.2); }
        }
        @keyframes fora-aurora-hue {
          from { filter: blur(60px) hue-rotate(0deg); }
          to   { filter: blur(60px) hue-rotate(360deg); }
        }
      `}</style>

      {/* Layered blurred colour blobs, hue-rotating for a living neon feel. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ animation: "fora-aurora-hue 18s linear infinite" }}
      >
        <div
          className="absolute left-1/2 top-1/2 h-[70vmax] w-[70vmax] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 30% 30%, #f967fb 0%, transparent 55%)," +
              "radial-gradient(circle at 70% 60%, #6958d5 0%, transparent 55%)",
            animation: "fora-aurora-a 16s ease-in-out infinite",
            willChange: "transform",
          }}
        />
        <div
          className="absolute left-1/2 top-1/2 h-[60vmax] w-[60vmax] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 60% 35%, #53bc28 0%, transparent 55%)," +
              "radial-gradient(circle at 35% 70%, #60aed5 0%, transparent 55%)",
            animation: "fora-aurora-b 20s ease-in-out infinite",
            willChange: "transform",
          }}
        />
      </div>

      {/* Slight darkening vignette so overlaid content stays readable. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, transparent 30%, rgba(5,6,10,0.55) 100%)",
        }}
      />

      {/* Content overlay (unchanged from the WebGL version). */}
      <div className="pointer-events-none relative z-10 h-full w-full">
        {children}
      </div>
    </div>
  );
}

export default TubesBackground;
