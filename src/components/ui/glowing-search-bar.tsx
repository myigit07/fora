"use client";

import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Presentational search input with an animated teal glow border on
 * focus/hover. No query state or results wiring — visual only.
 */
export function GlowingSearchBar({
  placeholder = "Ara…",
  className,
}: {
  placeholder?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "group/search focus-within:shadow-[0_0_0_1px_var(--primary),0_0_16px_0_color-mix(in_oklch,var(--primary)_45%,transparent)] flex items-center gap-2 rounded-lg border border-[#222222] bg-card px-3 py-1.5 transition-shadow duration-200 hover:border-primary/40",
        className
      )}
    >
      <Search className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-focus-within/search:text-primary" />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
    </div>
  );
}
