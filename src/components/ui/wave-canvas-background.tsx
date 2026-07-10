"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Full-bleed animated wave-mesh background (canvas + rAF), teal/gray tones.
 * Purely decorative — absolutely positioned behind content, non-interactive.
 * Renders a single static frame under prefers-reduced-motion.
 */
export function WaveCanvasBackground({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    let raf = 0;
    let width = 0;
    let height = 0;

    function resize() {
      const rect = canvas!.parentElement!.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas!.width = Math.max(1, width * dpr);
      canvas!.height = Math.max(1, height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const layers = [
      { amplitude: 26, wavelength: 340, speed: 0.00028, offset: 0.35, color: "rgba(77,191,168,0.16)" },
      { amplitude: 34, wavelength: 420, speed: 0.00019, offset: 0.55, color: "rgba(255,255,255,0.05)" },
      { amplitude: 20, wavelength: 260, speed: 0.00035, offset: 0.75, color: "rgba(77,191,168,0.08)" },
    ];

    function drawWave(t: number, layer: (typeof layers)[number]) {
      ctx!.beginPath();
      ctx!.moveTo(0, height);
      for (let x = 0; x <= width; x += 8) {
        const y =
          height * layer.offset +
          Math.sin(x / layer.wavelength + t * layer.speed) * layer.amplitude;
        ctx!.lineTo(x, y);
      }
      ctx!.lineTo(width, height);
      ctx!.closePath();
      ctx!.fillStyle = layer.color;
      ctx!.fill();
    }

    function render(t: number) {
      ctx!.clearRect(0, 0, width, height);
      layers.forEach((layer) => drawWave(t, layer));
      if (!reduceMotion) raf = requestAnimationFrame(render);
    }

    resize();
    render(0);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduceMotion) render(0);
    });
    ro.observe(canvas.parentElement!);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0", className)}
    />
  );
}
