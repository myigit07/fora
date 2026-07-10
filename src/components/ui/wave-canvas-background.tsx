"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Full-bleed animated wave-mesh background (canvas + rAF). Deep blue/purple/
 * gray toned layers drift and blur for an engaging dark hero backdrop, with
 * a thin teal highlight tracing the front crest to tie into FORA's accent.
 * Purely decorative — non-interactive. Renders one static frame under
 * prefers-reduced-motion.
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

    // Deep blue/purple/gray layers (back to front), one thin teal crest line up top.
    const layers = [
      { amplitude: 46, wavelength: 520, speed: 0.00012, offset: 0.28, color: "rgba(38,44,74,0.55)", blur: 40 },
      { amplitude: 38, wavelength: 400, speed: 0.00019, offset: 0.45, color: "rgba(60,42,90,0.4)", blur: 30 },
      { amplitude: 30, wavelength: 300, speed: 0.00026, offset: 0.62, color: "rgba(60,64,90,0.35)", blur: 22 },
      { amplitude: 22, wavelength: 220, speed: 0.00033, offset: 0.78, color: "rgba(20,22,30,0.6)", blur: 10 },
    ];

    function waveY(x: number, t: number, layer: (typeof layers)[number]) {
      return (
        height * layer.offset +
        Math.sin(x / layer.wavelength + t * layer.speed) * layer.amplitude +
        Math.sin(x / (layer.wavelength * 0.5) - t * layer.speed * 1.6) * (layer.amplitude * 0.3)
      );
    }

    function drawLayer(t: number, layer: (typeof layers)[number]) {
      ctx!.save();
      ctx!.filter = `blur(${layer.blur}px)`;
      ctx!.beginPath();
      ctx!.moveTo(0, height);
      for (let x = 0; x <= width; x += 10) {
        ctx!.lineTo(x, waveY(x, t, layer));
      }
      ctx!.lineTo(width, height);
      ctx!.closePath();
      ctx!.fillStyle = layer.color;
      ctx!.fill();
      ctx!.restore();
    }

    function drawCrestHighlight(t: number) {
      const layer = layers[0];
      ctx!.save();
      ctx!.filter = "blur(1.5px)";
      ctx!.beginPath();
      for (let x = 0; x <= width; x += 6) {
        const y = waveY(x, t, layer);
        if (x === 0) ctx!.moveTo(x, y);
        else ctx!.lineTo(x, y);
      }
      ctx!.strokeStyle = "rgba(77,191,168,0.35)";
      ctx!.lineWidth = 1.5;
      ctx!.stroke();
      ctx!.restore();
    }

    function render(t: number) {
      ctx!.clearRect(0, 0, width, height);
      layers.forEach((layer) => drawLayer(t, layer));
      drawCrestHighlight(t);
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
