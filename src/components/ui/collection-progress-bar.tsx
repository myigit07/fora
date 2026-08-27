import { cn } from "@/lib/utils";

/**
 * REDESIGN (shadcn monokrom): eski gökkuşağı gradient + sparkle + glow bar kaldırıldı.
 * Sade, sakin bir progress bar — muted track + primary fill. API korunur (percent, className).
 */
export function CollectionProgressBar({
  percent,
  className,
}: {
  percent: number;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className={cn(
        "relative h-2.5 w-full overflow-hidden rounded-full bg-muted",
        className
      )}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
