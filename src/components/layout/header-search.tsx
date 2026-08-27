"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuickCollectionDialog } from "@/components/quick-collection-dialog";
import { cn } from "@/lib/utils";
import { searchSales, type SaleSearchResult } from "@/app/(app)/search-actions";

const DEBOUNCE_MS = 300;

export function HeaderSearch({
  className,
  userRole,
}: {
  className?: string;
  userRole?: string;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SaleSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const canCollect = userRole === "FINANS";

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      // Clears stale results from the previous query before the debounced
      // search below runs (or is skipped entirely for an empty query).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    let cancelled = false;
    const timeoutId = setTimeout(() => {
      searchSales(trimmed)
        .then((rows) => {
          if (cancelled) return;
          setResults(Array.isArray(rows) ? rows : []);
          setIsLoading(false);
          setIsOpen(true);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setIsLoading(false);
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

  function goToDetail(saleId: string) {
    setIsOpen(false);
    setQuery("");
    router.push(`/satislar/${saleId}`);
  }

  const hasQuery = query.trim().length > 0;

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="group/search flex h-8 w-full items-center gap-2 rounded-lg border border-input bg-card px-2.5 transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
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
      </div>

      {hasQuery && (
        <div
          className={cn(
            "absolute left-0 right-0 top-full z-40 mt-2 max-h-80 overflow-y-auto rounded-lg border border-border bg-card shadow-sm",
            !isOpen && "hidden"
          )}
        >
          {(results?.length ?? 0) === 0 && !isLoading ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">Sonuç bulunamadı.</p>
          ) : (
            results?.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {r.customerName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.projectName} · Daire {r.unitNo}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => goToDetail(r.id)}
                  >
                    Detaylar
                  </Button>
                  {canCollect && (
                    <QuickCollectionDialog
                      saleId={r.id}
                      trigger={
                        <Button type="button" size="sm">
                          Tahsilat
                        </Button>
                      }
                    />
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
