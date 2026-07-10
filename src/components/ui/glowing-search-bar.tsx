"use client";

import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Presentational search input with a rotating conic-gradient glow border
 * (animated via the CSS `--angle` custom property), intensifying on
 * hover/focus. No query state or results wiring — visual only.
 */
export function GlowingSearchBar({
  placeholder = "Ara…",
  className,
}: {
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("group/search relative rounded-lg p-px", className)}>
      <div
        aria-hidden="true"
        className="animate-border-rotate absolute inset-0 rounded-lg opacity-50 transition-opacity duration-300 group-hover/search:opacity-80 group-focus-within/search:opacity-100"
        style={{
          background:
            "conic-gradient(from var(--angle), transparent 0%, var(--primary) 12%, transparent 28%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-lg opacity-0 blur-md transition-opacity duration-300 group-focus-within/search:opacity-60"
        style={{ backgroundColor: "color-mix(in oklch, var(--primary) 45%, transparent)" }}
      />
      <div className="relative flex items-center gap-2 rounded-[7px] bg-card px-3 py-1.5">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-focus-within/search:text-primary" />
        <input
          type="search"
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
    </div>
  );
}
