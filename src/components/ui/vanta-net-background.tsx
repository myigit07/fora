"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function VantaNetBackground({ className }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Yerel geliştirmede sürekli çalışan WebGL (three.js/Vanta) sahnesi zayıf GPU'lu
  // veya donanım hızlandırması yazılımsala düşen makinelerde tüm sistemi
  // dondurabiliyor. `NEXT_PUBLIC_DISABLE_WEBGL=1` ise efekti hiç başlatma; arka plan
  // düz koyu renk kalır. Prod'da bayrak set edilmediği için davranış değişmez.
  //
  // NOT (CSP): Vanta NET yalnızca `three` kullanır ve `three`/`vanta.net` içinde
  // `new Function`/eval YOKTUR (doğrulandı) — bu yüzden bu arka plan hiçbir zaman
  // CSP `script-src` eval hatasına sebep olmadı. O hata /hakkinda'daki
  // `threejs-components` (TSL node JIT) kaynaklıydı; login'i değiştirmeye gerek yok.
  const webglDisabled = process.env.NEXT_PUBLIC_DISABLE_WEBGL === "1";

  useEffect(() => {
    if (webglDisabled) return;

    let effect: { destroy: () => void } | null = null;
    let cancelled = false;

    Promise.all([import("three"), import("vanta/dist/vanta.net.min")]).then(
      ([THREE, { default: NET }]) => {
        if (cancelled || !containerRef.current) return;
        effect = NET({
          el: containerRef.current,
          THREE,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200.0,
          minWidth: 200.0,
          scale: 1.0,
          scaleMobile: 0.5,
          color: 0xffffff,
          backgroundColor: 0x0,
          points: 6.0,
          spacing: 12.0,
        });
      }
    );

    return () => {
      cancelled = true;
      effect?.destroy();
    };
  }, [webglDisabled]);

  return <div ref={containerRef} className={cn("h-full w-full", className)} />;
}
