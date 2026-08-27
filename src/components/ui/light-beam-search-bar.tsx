import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * REDESIGN (shadcn monokrom): eski dönen violet→cyan "light beam" arama kabuğu
 * kaldırıldı. Artık sade, bordered bir input kabuğu — bg-card + hairline border +
 * focus ring. API korunur (className, children); header araması bundan besleniyor.
 */
export function LightBeamSearchBar({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
  gradientColors?: [string, string, string];
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 transition-[color,box-shadow,border-color] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40",
        className
      )}
    >
      {children}
    </div>
  );
}
