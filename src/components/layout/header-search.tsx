"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuickCollectionDialog } from "@/components/quick-collection-dialog";
import { CollectionDialog } from "@/app/(app)/satislar/[id]/collection-dialog";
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

  // GEÇİCİ (2026-09-11): SATIS de tahsilat girebilir (FINANS ile eşit yetki,
  // kullanıcı kararı); YONETICI salt-okunur. KALICI hâlde bu `=== "FINANS"` olmalı.
  // bkz. CLAUDE.md "Roles".
  const canCollect = userRole !== "YONETICI";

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

  function navigate(href: string) {
    setIsOpen(false);
    setQuery("");
    router.push(href);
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
            // Input altında ortalanmış, input'tan (max-w-sm) daha geniş bir panel:
            // header ortasında iki yanda boşluk var, viewport'u aşmadan genişler.
            // Böylece ORTAK satırındaki uzun daire listesi ("Daire D23, D38, …")
            // rahatça sığar; satır ayrıca sarabilir (aşağıya bkz.).
            "absolute left-1/2 top-full z-40 mt-2 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 max-h-80 overflow-y-auto rounded-lg border border-border bg-card shadow-sm",
            !isOpen && "hidden"
          )}
        >
          {(results?.length ?? 0) === 0 && !isLoading ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">Sonuç bulunamadı.</p>
          ) : (
            results?.map((r) => {
              const isOrtak = r.kind === "ortak";
              const key = isOrtak ? `c:${r.contractId}` : `s:${r.id}`;
              const subtitle = isOrtak
                ? `${r.projectName} · Daire ${r.unitNos.join(", ")} · Sözleşme ${r.contractNumber}`
                : `${r.projectName} · Daire ${r.unitNo}${
                    r.contractNumber ? ` · Sözleşme ${r.contractNumber}` : ""
                  }`;
              // Both kinds open the Sözleşme Kartı. A DAIRE_BAZLI/legacy sale
              // routes to its parent contract; a null-contract legacy sale (none
              // remain post-reseed) falls back to the Satış Sözleşmeleri list.
              const detailHref = isOrtak
                ? `/sozlesmeler/${r.contractId}`
                : r.contractId
                  ? `/sozlesmeler/${r.contractId}`
                  : "/satislar";
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
                      <span className="truncate">{r.customerName}</span>
                      {r.cancelled && (
                        <span className="shrink-0 rounded bg-danger-bg px-1.5 py-0.5 text-[10px] font-semibold text-danger-text">
                          İptal
                        </span>
                      )}
                    </p>
                    {/* Sarabilir (truncate yok): 3+ daireli ORTAK sözleşmelerde
                        tam daire listesi kesilmeden okunur. */}
                    <p className="text-xs leading-snug text-muted-foreground">{subtitle}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigate(detailHref)}
                    >
                      Detaylar
                    </Button>
                    {/* Tahsilat: ORTAK → sözleşme seviyesi (createContractCollection);
                        DAIRE_BAZLI/legacy → per-daire (createCollection). Aynı inline
                        diyalog deneyimi, sayfa geçişi yok. İptal edilmiş (salt-okunur)
                        sözleşmede tahsilat girişi kapalı (Faz 5c). */}
                    {canCollect &&
                      !r.cancelled &&
                      (isOrtak ? (
                        <CollectionDialog
                          contractId={r.contractId}
                          onSaved={() => {}}
                          trigger={
                            <Button type="button" size="sm">
                              Tahsilat
                            </Button>
                          }
                        />
                      ) : (
                        <QuickCollectionDialog
                          saleId={r.id}
                          trigger={
                            <Button type="button" size="sm">
                              Tahsilat
                            </Button>
                          }
                        />
                      ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
