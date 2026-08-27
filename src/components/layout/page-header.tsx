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
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="icon-chip">
            <Icon className="h-4.5 w-4.5 text-muted-foreground" />
          </div>
        )}
        <div>
          <h1
            className={cn(
              "font-heading text-xl leading-tight font-semibold tracking-[-0.017em] text-foreground sm:text-2xl",
              titleClassName
            )}
          >
            {title}
          </h1>
          {description && (
            <p className="mt-0.5 text-sm text-muted-foreground">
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
