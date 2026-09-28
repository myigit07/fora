import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  icon: Icon,
  title,
  titleClassName,
  description,
  actions,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  titleClassName?: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3",
        className
      )}
    >
      {/* Genel Bakış yoğunluğu (masaüstü kök 14px'te): başlık 18px, açıklama 12px,
          ikon kutusu 28px. */}
      <div className="flex items-center gap-2.5">
        {Icon && (
          <div className="icon-chip size-8">
            <Icon className="size-4 text-muted-foreground" />
          </div>
        )}
        <div>
          <h1
            className={cn(
              "font-heading text-[1.2857rem] leading-tight font-semibold tracking-[-0.017em] text-foreground",
              titleClassName
            )}
          >
            {title}
          </h1>
          {description && (
            <p className="mt-0.5 text-[0.8571rem] text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
