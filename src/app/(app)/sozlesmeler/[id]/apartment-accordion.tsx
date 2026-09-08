"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sözleşme Kartı'ndaki daire kartı için animasyonlu açılır/kapanır sarmalayıcı.
 *
 * Native <details> anlık açılıyordu; burada erişilebilir bir disclosure deseni
 * (aria-expanded'lı <button> + bölge) + `grid-template-rows: 0fr↔1fr` geçişiyle
 * çift yönlü (aç/kapa) yumuşak yükseklik animasyonu sağlanır (tüm evergreen
 * tarayıcılarda çalışır). Kapalıyken içerik DOM'da kalır ama `inert` ile klavye/
 * erişilebilirlik ağacından çıkarılır. `prefers-reduced-motion`'da geçiş kapanır.
 *
 * children = server component olan <SaleCard> (RSC composition ile geçirilir;
 * sadece görünürlük CSS ile yönetilir, veri yine sunucuda render edilir).
 */
export function ApartmentAccordion({
  left,
  right,
  defaultOpen = false,
  children,
}: {
  left: ReactNode;
  right: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={cn(
        "rounded-lg border border-border/60 bg-muted/10 transition-colors",
        open && "bg-muted/20"
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center gap-3 p-4 text-left"
      >
        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">{left}</div>
          <div className="flex shrink-0 items-center gap-3">{right}</div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none",
            open && "rotate-180"
          )}
        />
      </button>
      <div
        className="grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden" inert={!open || undefined}>
          <div className="border-t border-border/60 p-4">{children}</div>
        </div>
      </div>
    </div>
  );
}
