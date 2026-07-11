"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { GlowingSearchBar } from "@/components/ui/glowing-search-bar";
import { cn } from "@/lib/utils";
import { searchSales, type SaleSearchResult } from "@/app/(app)/search-actions";

const DEBOUNCE_MS = 300;

export function HeaderSearch({ className }: { className?: string }) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SaleSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    let cancelled = false;
    const timeoutId = setTimeout(() => {
      searchSales(trimmed).then((rows) => {
        if (cancelled) return;
        setResults(rows);
        setIsLoading(false);
        setIsOpen(true);
      });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [query]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSelect(saleId: string) {
    setIsOpen(false);
    setQuery("");
    router.push(`/satislar/${saleId}`);
  }

  const showDropdown = isOpen && query.trim().length > 0;

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <GlowingSearchBar className="w-full">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-focus-within/search:text-primary" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => query.trim() && setIsOpen(true)}
          placeholder="Müşteri adı veya daire no ara…"
          aria-label="Müşteri adı veya daire no ara"
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {isLoading && (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
        )}
      </GlowingSearchBar>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-80 overflow-y-auto rounded-lg border border-white/10 bg-card shadow-lg">
          {results.length === 0 && !isLoading ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">Sonuç bulunamadı.</p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelect(r.id)}
                className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted/50"
              >
                <span className="font-medium text-foreground">{r.customerName}</span>
                <span className="text-xs text-muted-foreground">
                  {r.projectName} · Daire {r.unitNo}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
