"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";

/**
 * Real Three.js particle scene: a 3D object "woven" from points of light
 * that gently reacts to cursor position. Purely decorative — non-interactive
 * (pointer-events-none), teal-tinted to match FORA's accent. Renders a single
 * static frame under prefers-reduced-motion.
 */
export function WovenLightHero({ className }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 6;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    // "Woven" point cloud: interleaved rings of a sphere, perturbed radially
    // to read as strands of light woven around a 3D form.
    const RINGS = 48;
    const POINTS_PER_RING = 90;
    const positions = new Float32Array(RINGS * POINTS_PER_RING * 3);
    let idx = 0;
    for (let r = 0; r < RINGS; r++) {
      const phi = (r / RINGS) * Math.PI;
      for (let p = 0; p < POINTS_PER_RING; p++) {
        const theta = (p / POINTS_PER_RING) * Math.PI * 2 + (r % 2 === 0 ? 0 : Math.PI / POINTS_PER_RING);
        const weave = 1 + 0.06 * Math.sin(theta * 6 + phi * 8);
        const radius = 2.1 * weave;
        positions[idx++] = radius * Math.sin(phi) * Math.cos(theta);
        positions[idx++] = radius * Math.cos(phi);
        positions[idx++] = radius * Math.sin(phi) * Math.sin(theta);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: new THREE.Color("#4dbfa8"),
      size: 0.028,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geometry, material);
    const group = new THREE.Group();
    group.add(points);
    scene.add(group);

    let width = 0;
    let height = 0;
    function resize() {
      const rect = container!.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    }
    resize();

    let pointerX = 0;
    let pointerY = 0;
    function onPointerMove(e: PointerEvent) {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    }
    window.addEventListener("pointermove", onPointerMove);

    function onContextLost(e: Event) {
      e.preventDefault();
    }
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    let raf = 0;
    let t = 0;
    function render() {
      t += 0.0022;
      group.rotation.y = t + pointerX * 0.35;
      group.rotation.x = pointerY * 0.2;
      renderer.render(scene, camera);
      if (!reduceMotion) raf = requestAnimationFrame(render);
    }
    render();

    const ro = new ResizeObserver(() => {
      resize();
      if (reduceMotion) render();
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    />
  );
}
