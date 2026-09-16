"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface TubesBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  // Click to recolour the tubes + lights (matches the original threejs-components effect).
  enableClickInteraction?: boolean;
}

// ---------------------------------------------------------------------------
// Faithful raw-three.js recreation of the `threejs-components` "tubes1" cursor
// effect that used to power /hakkinda.
//
// WHY hand-built: the original library renders with the WebGPU/TSL node pipeline
// and JIT-compiles its shader nodes with `new Function(...)`, which the
// production CSP (`script-src` without 'unsafe-eval') blocks — surfacing as the
// repeating "Content Security Policy blocks the use of eval" console error.
// three.js *core* + the classic postprocessing addons (EffectComposer /
// UnrealBloomPass) contain NO eval/new Function, so this reproduces the exact
// same look on the eval-free WebGLRenderer path.
//
// The behaviour below is ported 1:1 from the library's minified source
// (build/cursors/tubes1.min.js): 16 spindle-shaped tubes (radius tapers to 0 at
// both ends) that chase the cursor as a lerp trail, drift along a Lissajous
// figure-8 while idle, a metallic material lit only by 4 coloured corner point
// lights, and an UnrealBloom pass — recolourable on click. Defaults match the
// library's `cB` (tubes) and `NB` (app) config objects verbatim.
// ---------------------------------------------------------------------------

// Tube defaults (library `cB`).
const COUNT = 16;
const TUBE_COLORS = ["#f967fb", "#53bc28", "#6958d5"];
const MIN_RADIUS = 0.005;
const MAX_RADIUS = 0.05;
const MIN_TUBULAR_SEGMENTS = 32;
const MAX_TUBULAR_SEGMENTS = 128;
const RADIAL_SEGMENTS = 8;
// NOTE: the library renders on the WebGPU/node pipeline; its light intensity
// (200) and metalness (1) are calibrated for that renderer's exposure + tone
// mapping. This project runs the classic WebGLRenderer on three r134 (older
// non-physical exposure), so on that pipeline intensity 200 + metalness 1 blows
// the whole scene out to pure white. To reproduce the SAME neon look we render
// with physically-correct lights (decay 2), a lower intensity, a touch of
// self-emissive so the thin tubes keep their own hue, and no tone mapping —
// tuned to match the original's vivid coloured-tube appearance.
const MATERIAL = { metalness: 0.85, roughness: 0.3 } as const;
const EMISSIVE_INTENSITY = 0.4;
const LIGHT_INTENSITY = 55;
const LIGHT_DECAY = 2;
const LIGHT_COLORS = ["#83f36e", "#fe8a2e", "#ff008a", "#60aed5"];
const LERP = 0.5;
const NOISE = 0.05;

// App defaults (library `NB`, bloom radius/strength nudged for the WebGL path).
const BLOOM = { threshold: 0, strength: 1.6, radius: 0.6 } as const;
const SLEEP_RADIUS_X = 300;
const SLEEP_RADIUS_Y = 150;
const SLEEP_TIME_SCALE_1 = 1;
const SLEEP_TIME_SCALE_2 = 2;

function randomHexColor(): string {
  return "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
}

// Cheap, dependency-free curl-ish 3D noise → 3 components in ~[-1.5, 1.5].
// Stands in for the library's simplex sampler; the noise amplitude is tiny
// (0.05), so it only adds subtle per-tube jitter — an exact match is needless.
function curlNoise(x: number, y: number, z: number, out: [number, number, number]) {
  out[0] = Math.sin(x * 1.7 + z * 0.3) + 0.5 * Math.sin(x * 3.1 - y * 1.3);
  out[1] = Math.sin(y * 1.9 + x * 0.4) + 0.5 * Math.sin(y * 2.7 + z * 1.1);
  out[2] = Math.sin(z * 2.3 + y * 0.5) + 0.5 * Math.sin(z * 3.3 - x * 0.9);
}

// Sample a linear gradient across an array of hex colours (library `getColorAt`).
function gradientAt(colors: string[], THREE: typeof import("three"), t: number): InstanceType<typeof import("three").Color> {
  const stops = colors.map((c) => new THREE.Color(c));
  const p = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.floor(p);
  const a = stops[i];
  if (i >= stops.length - 1) return a.clone();
  const b = stops[i + 1];
  const f = p - i;
  return new THREE.Color(a.r + f * (b.r - a.r), a.g + f * (b.g - a.g), a.b + f * (b.b - a.b));
}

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
        const getW = () => parent?.clientWidth || window.innerWidth;
        const getH = () => parent?.clientHeight || window.innerHeight;
        let w = getW();
        let h = getH();

        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        renderer.setClearColor(0x000000, 1);
        // Physically-correct lights so the corner point lights' decay/intensity
        // behave like the original's renderer instead of blowing out to white.
        (renderer as unknown as { physicallyCorrectLights: boolean }).physicallyCorrectLights = true;
        const sRGB = (THREE as unknown as { sRGBEncoding?: number }).sRGBEncoding;
        if (sRGB !== undefined) {
          (renderer as unknown as { outputEncoding: number }).outputEncoding = sRGB;
        }
        renderer.toneMapping = THREE.NoToneMapping;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
        camera.position.set(0, 0, 5);
        camera.lookAt(0, 0, 0);

        // 4 coloured point lights at the corners (library `initLights`).
        for (let i = 0; i < 4; i++) {
          const light = new THREE.PointLight(LIGHT_COLORS[i], LIGHT_INTENSITY);
          light.decay = LIGHT_DECAY;
          light.position.set(i < 2 ? -5 : 5, i % 2 === 0 ? -5 : 5, 5);
          scene.add(light);
        }

        // --- Spindle tube: a TubeGeometry whose radius tapers to 0 at both ends
        // via sin(h·π), rebuilt every frame from its (mutating) curve points. ---
        type Tube = {
          mesh: InstanceType<typeof THREE.Mesh>;
          material: InstanceType<typeof THREE.MeshStandardMaterial>;
          geometry: InstanceType<typeof THREE.TubeGeometry>;
          curve: InstanceType<typeof THREE.CatmullRomCurve3>;
          points: InstanceType<typeof THREE.Vector3>[];
          tubularSegments: number;
          radius: number;
          timeDelta: number;
          to: InstanceType<typeof THREE.Vector3>;
        };

        const P = new THREE.Vector3();
        const N = new THREE.Vector3();

        function rebuild(tube: Tube) {
          const { curve, geometry, tubularSegments, radius } = tube;
          const frames = curve.computeFrenetFrames(curve.points.length, false);
          const position = geometry.getAttribute("position");
          const normal = geometry.getAttribute("normal");
          for (let i = 0; i <= tubularSegments; i++) {
            const hh = i / tubularSegments;
            const c = Math.sin(hh * Math.PI) * radius; // taper
            P.copy(curve.points[i]);
            let idx = i * (RADIAL_SEGMENTS + 1);
            const nrm = frames.normals[i];
            const bnrm = frames.binormals[i];
            for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
              const v = (j / RADIAL_SEGMENTS) * Math.PI * 2;
              const s = Math.sin(v);
              const r = -Math.cos(v);
              N.set(
                r * nrm.x + s * bnrm.x,
                r * nrm.y + s * bnrm.y,
                r * nrm.z + s * bnrm.z
              ).normalize();
              position.setXYZ(idx, P.x + c * N.x, P.y + c * N.y, P.z + c * N.z);
              normal.setXYZ(idx, N.x, N.y, N.z);
              idx++;
            }
          }
          position.needsUpdate = true;
          normal.needsUpdate = true;
        }

        const tubes: Tube[] = [];
        for (let i = 0; i < COUNT; i++) {
          const radius = THREE.MathUtils.randFloat(MIN_RADIUS, MAX_RADIUS);
          const tubularSegments = THREE.MathUtils.randInt(MIN_TUBULAR_SEGMENTS, MAX_TUBULAR_SEGMENTS);
          const pts: InstanceType<typeof THREE.Vector3>[] = new Array(tubularSegments + 1)
            .fill(0)
            .map((_, k) => new THREE.Vector3(0, 0, (-k / tubularSegments) * 2));
          const curve = new THREE.CatmullRomCurve3(pts);
          const geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, RADIAL_SEGMENTS, false);
          const material = new THREE.MeshStandardMaterial({
            metalness: MATERIAL.metalness,
            roughness: MATERIAL.roughness,
            emissiveIntensity: EMISSIVE_INTENSITY,
          });
          const mesh = new THREE.Mesh(geometry, material);
          const tube: Tube = {
            mesh,
            material,
            geometry,
            curve,
            points: curve.points,
            tubularSegments,
            radius,
            timeDelta: 100 * Math.random(),
            to: new THREE.Vector3(),
          };
          rebuild(tube);
          scene.add(mesh);
          tubes.push(tube);
        }

        function setTubeColors(colors: string[]) {
          tubes.forEach((tube, i) => {
            const c = gradientAt(colors, THREE, i / (tubes.length - 1));
            tube.material.color.copy(c);
            tube.material.emissive.copy(c);
          });
        }
        setTubeColors(TUBE_COLORS);

        // Post-processing: UnrealBloom (library `NB.bloom`).
        const composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        const bloom = new UnrealBloomPass(
          new THREE.Vector2(w, h),
          BLOOM.strength,
          BLOOM.radius,
          BLOOM.threshold
        );
        composer.addPass(bloom);
        composer.setSize(w, h);

        // Pointer → world position on the z=0 plane facing the camera.
        const raycaster = new THREE.Raycaster();
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
        const planeNormal = new THREE.Vector3();
        const target = new THREE.Vector3();
        const hoverPoint = new THREE.Vector3();
        const pointer = new THREE.Vector2();
        let hovering = false;

        const onPointerMove = (e: PointerEvent) => {
          const rect = canvas.getBoundingClientRect();
          const inside =
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom;
          hovering = inside;
          if (!inside) return;
          pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointer, camera);
          camera.getWorldDirection(planeNormal);
          plane.normal.copy(planeNormal);
          raycaster.ray.intersectPlane(plane, hoverPoint);
        };
        const onPointerLeave = () => {
          hovering = false;
        };
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerleave", onPointerLeave);

        const onResize = () => {
          w = getW();
          h = getH();
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          composer.setSize(w, h);
        };
        window.addEventListener("resize", onResize);

        recolorRef.current = () => {
          setTubeColors([randomHexColor(), randomHexColor(), randomHexColor()]);
          const lights = scene.children.filter(
            (c): c is InstanceType<typeof THREE.PointLight> => (c as { isPointLight?: boolean }).isPointLight === true
          );
          lights.forEach((light) => light.color.set(randomHexColor()));
        };

        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const noiseOut: [number, number, number] = [0, 0, 0];

        function updateTube(tube: Tube, elapsed: number) {
          // Noisy target (library `lerpTo`).
          curlNoise(
            0.01 * target.x + 0.04 * elapsed + tube.timeDelta,
            0.01 * target.y + 0.048 * elapsed + tube.timeDelta,
            0.01 * target.z + 0.06 * elapsed + tube.timeDelta,
            noiseOut
          );
          tube.to.copy(target);
          tube.to.x += noiseOut[0] * NOISE;
          tube.to.y += noiseOut[1] * NOISE;
          tube.to.z += noiseOut[2] * NOISE;
          // Head chases the target; every following point chases the one before
          // it → an exponentially-spaced trailing snake.
          tube.points[0].lerp(tube.to, LERP);
          for (let i = 1; i < tube.points.length; i++) {
            tube.points[i].lerp(tube.points[i - 1], LERP);
          }
          rebuild(tube);
        }

        const start = performance.now();
        function frame(now: number, still = false) {
          const elapsed = still ? 6 : (now - start) / 1000;
          if (hovering) {
            target.copy(hoverPoint);
          } else {
            // Idle Lissajous figure-8, in world units (library sleep mode).
            const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
            const worldPerPixel = (visibleHeight * camera.aspect) / Math.max(1, w);
            const nx = SLEEP_RADIUS_X * worldPerPixel;
            const ny = SLEEP_RADIUS_Y * worldPerPixel;
            target.x = nx * Math.cos(elapsed * SLEEP_TIME_SCALE_1);
            target.y = ny * Math.sin(elapsed * SLEEP_TIME_SCALE_2);
            target.z = 0;
          }
          for (const tube of tubes) updateTube(tube, elapsed);
          composer.render();
          if (!reduceMotion) raf = requestAnimationFrame(frame);
        }
        if (reduceMotion) frame(0, true);
        else raf = requestAnimationFrame(frame);

        dispose = () => {
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("pointerleave", onPointerLeave);
          window.removeEventListener("resize", onResize);
          tubes.forEach((tube) => {
            tube.geometry.dispose();
            tube.material.dispose();
          });
          bloom.dispose();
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
