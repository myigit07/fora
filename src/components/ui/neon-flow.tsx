"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface TubesBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  // Click to recolour the tubes (matches the original threejs-components effect).
  enableClickInteraction?: boolean;
}

const TUBE_COLORS = [0xf967fb, 0x53bc28, 0x6958d5];
const POINTS = 10;

function randomHexColor(): number {
  return Math.floor(Math.random() * 0xffffff);
}

// Raw-three.js recreation of the former `threejs-components` "tubes" neon effect
// on /hakkinda. The original library JIT-compiled its TSL shader nodes with
// `new Function(...)`, which the production CSP (`script-src` without
// 'unsafe-eval') blocks — surfacing as the repeating "Content Security Policy
// blocks the use of eval" console error. three.js core + its postprocessing
// addons contain NO eval/new Function (verified), so this hand-built scene keeps
// the same glowing-neon-tubes look without tripping the CSP: animated TubeGeometry
// curves in the original palette, lit purely by an UnrealBloom pass. Preserves the
// `{ children, className, enableClickInteraction }` API.
export function TubesBackground({
  children,
  className,
  enableClickInteraction = true,
}: TubesBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recolorRef = useRef<(() => void) | null>(null);

  // A perpetually running WebGL scene can freeze weak/software-rendered GPUs;
  // `NEXT_PUBLIC_DISABLE_WEBGL=1` skips it (dark background stays). Unset in prod.
  const webglDisabled = process.env.NEXT_PUBLIC_DISABLE_WEBGL === "1";

  useEffect(() => {
    if (webglDisabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let raf = 0;
    let dispose: (() => void) | undefined;

    Promise.all([
      import("three"),
      import("three/examples/jsm/postprocessing/EffectComposer.js"),
      import("three/examples/jsm/postprocessing/RenderPass.js"),
      import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
    ])
      .then(([THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }]) => {
        if (cancelled) return;

        const parent = canvas.parentElement;
        const w = parent?.clientWidth || window.innerWidth;
        const h = parent?.clientHeight || window.innerHeight;

        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(w, h, false);
        renderer.setClearColor(0x000000, 1);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 100);
        camera.position.set(0, 0, 7);

        const tubes = TUBE_COLORS.map((color, i) => {
          const mat = new THREE.MeshBasicMaterial({ color });
          const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
          scene.add(mesh);
          return { mesh, mat, phase: i * 2.1 };
        });

        function buildCurve(t: number, phase: number) {
          const pts = [];
          for (let j = 0; j < POINTS; j++) {
            const p = j / (POINTS - 1);
            const x = (p - 0.5) * 12;
            const y =
              Math.sin(p * 6.0 + t + phase) * 1.6 +
              Math.sin(p * 2.0 - t * 0.6 + phase) * 0.8;
            const z = Math.cos(p * 4.0 + t * 0.8 + phase) * 1.6;
            pts.push(new THREE.Vector3(x, y, z));
          }
          return new THREE.CatmullRomCurve3(pts);
        }

        const composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        const bloom = new UnrealBloomPass(
          new THREE.Vector2(w, h),
          1.7,
          0.6,
          0.0
        );
        composer.addPass(bloom);
        composer.setSize(w, h);

        let mx = 0;
        let my = 0;
        const onPointerMove = (e: PointerEvent) => {
          mx = e.clientX / window.innerWidth - 0.5;
          my = e.clientY / window.innerHeight - 0.5;
        };
        window.addEventListener("pointermove", onPointerMove);

        const onResize = () => {
          const nw = parent?.clientWidth || window.innerWidth;
          const nh = parent?.clientHeight || window.innerHeight;
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh, false);
          composer.setSize(nw, nh);
        };
        window.addEventListener("resize", onResize);

        recolorRef.current = () => {
          tubes.forEach((tube) => tube.mat.color.setHex(randomHexColor()));
        };

        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;

        const start = performance.now();
        function frame(now: number, still = false) {
          const t = still ? 6 : ((now - start) / 1000) * 0.5;
          for (const tube of tubes) {
            const curve = buildCurve(t, tube.phase);
            const geo = new THREE.TubeGeometry(curve, 160, 0.12, 12, false);
            tube.mesh.geometry.dispose();
            tube.mesh.geometry = geo;
          }
          camera.position.x += (mx * 2 - camera.position.x) * 0.05;
          camera.position.y += (-my * 1.2 - camera.position.y) * 0.05;
          camera.lookAt(0, 0, 0);
          composer.render();
          if (!reduceMotion) raf = requestAnimationFrame(frame);
        }
        if (reduceMotion) frame(0, true);
        else raf = requestAnimationFrame(frame);

        dispose = () => {
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("resize", onResize);
          tubes.forEach((tube) => {
            tube.mesh.geometry.dispose();
            tube.mat.dispose();
          });
          renderer.dispose();
          recolorRef.current = null;
        };
      })
      .catch(() => {
        // WebGL / addon load failed — leave the dark background in place.
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      dispose?.();
    };
  }, [webglDisabled]);

  const handleClick = () => {
    if (enableClickInteraction) recolorRef.current?.();
  };

  return (
    <div
      className={cn(
        "relative h-full min-h-[400px] w-full overflow-hidden bg-black",
        className
      )}
      onClick={handleClick}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      <div className="pointer-events-none relative z-10 h-full w-full">
        {children}
      </div>
    </div>
  );
}

export default TubesBackground;
