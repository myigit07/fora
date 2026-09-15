"use client";

import { cn } from "@/lib/utils";

// Pure-CSS replacement for the former three.js/Vanta "NET" WebGL background.
// The WebGL version pulled in `three` + `vanta` (heavy) and, on weak/soft-render
// GPUs, could freeze the whole machine (hence the old NEXT_PUBLIC_DISABLE_WEBGL
// escape hatch). It also has no eval, but the sibling decorative effect on
// /hakkinda (threejs-components) tripped the CSP `script-src` eval block — so both
// WebGL backgrounds were retired in favour of static CSS. This keeps the same
// dark "network of points" feel: a faint dot grid, softly masked to the centre,
// over a deep gradient with two slowly drifting glows. No JS, no WebGL, no eval.
export function VantaNetBackground({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden bg-[#0a0e17]",
        className
      )}
    >
      <style>{`
        @keyframes fora-net-drift {
          0%   { transform: translate3d(-4%, -3%, 0) scale(1.05); }
          50%  { transform: translate3d(4%, 3%, 0) scale(1.12); }
          100% { transform: translate3d(-4%, -3%, 0) scale(1.05); }
        }
      `}</style>
      {/* Deep radial base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 35%, #16233b 0%, #0a0e17 60%, #05070c 100%)",
        }}
      />
      {/* Slowly drifting colored glows (the "energy" of the old net) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(40% 40% at 25% 30%, rgba(59,130,246,0.20), transparent 70%)," +
            "radial-gradient(35% 35% at 78% 68%, rgba(139,92,246,0.16), transparent 70%)",
          animation: "fora-net-drift 22s ease-in-out infinite",
          willChange: "transform",
        }}
      />
      {/* Faint dot grid → the "points" of the network, masked to fade at the edges */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1.4px)",
          backgroundSize: "clamp(26px, 3.6vw, 42px) clamp(26px, 3.6vw, 42px)",
          WebkitMaskImage:
            "radial-gradient(ellipse at 50% 40%, #000 38%, transparent 78%)",
          maskImage:
            "radial-gradient(ellipse at 50% 40%, #000 38%, transparent 78%)",
          opacity: 0.5,
        }}
      />
    </div>
  );
}
