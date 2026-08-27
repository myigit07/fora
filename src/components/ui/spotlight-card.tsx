import { cn } from "@/lib/utils";

/**
 * REDESIGN (shadcn monokrom): cursor-takipli teal/glow "GlowCard" efekti kaldırıldı.
 * Artık sadece standart, sakin bir kart yüzeyi (glass-panel = beyaz kart + 1px border).
 * API/children korunur; dashboard KPI kartları artık restrained shadcn görünür.
 */
export function SpotlightCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("glass-panel relative overflow-hidden", className)}>
      {children}
    </div>
  );
}
