"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useDropdownDensity } from "@/components/dropdown-density";
import { useFormItemId } from "@/components/ui/form";

export type ComboboxOption = {
  value: string;
  label: string;
  keywords?: string;
  /**
   * Rakam bazlı eşleşme anahtarları (ör. telefon — `phoneSearchDigits`). Arama
   * metninde en az 3 rakam varsa yalnız rakamları bu anahtarlarda aranır; böylece
   * "0532 123", "+90532123" ya da "532123" biçimli numarayı bulur.
   */
  digitKeywords?: string;
};

export function Combobox({
  options,
  value,
  onChange,
  placeholder = "Seçin...",
  searchPlaceholder = "Ara...",
  emptyText = "Sonuç bulunamadı.",
  createNewLabel,
  onCreateNew,
  disabled,
  className,
  side = "bottom",
}: {
  options: ComboboxOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  createNewLabel?: string;
  onCreateNew?: () => void;
  disabled?: boolean;
  className?: string;
  // Menünün açılma yönü. Varsayılan "bottom" (aşağı). "top" → yukarı açılır ve
  // sayfa boyunu uzatmaz. collisionAvoidance side:"none" olduğundan seçilen yön
  // sabit kalır (yer olmasa bile ters çevrilmez).
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const density = useDropdownDensity();
  // Adopt the FormItem's id so a paired <FormLabel htmlFor=...> associates with
  // this trigger (undefined outside a form → no id rendered).
  const formItemId = useFormItemId();

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return options;
    const qDigits = q.replace(/\D/g, "");
    return options.filter(
      (o) =>
        `${o.label} ${o.keywords ?? ""}`.toLocaleLowerCase("tr").includes(q) ||
        (qDigits.length >= 3 && !!o.digitKeywords && o.digitKeywords.includes(qDigits))
    );
  }, [options, query]);

  const selected = options.find((o) => o.value === value);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            id={formItemId}
            variant="outline"
            disabled={disabled}
            className={cn(
              // Button'ın hover/active scale'i tetikleyiciyi büyütüp/küçültüyor,
              // bu da açık popover'ın tutturulduğu rect'i değiştirip listeyi
              // kaydırıyor/yeniden boyutlandırıyordu. Listbox tetikleyicilerinde
              // ölçeklemeyi kapat — açık liste sabit kalsın ve doğru konumlansın.
              "w-full justify-between font-normal hover:not-disabled:scale-100 active:not-disabled:scale-100",
              !selected && "text-muted-foreground",
              className
            )}
          />
        }
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <span className="flex shrink-0 items-center gap-1">
          {selected && !disabled && (
            // Seçili değeri temizler. `<button>` yerine role="button" span:
            // PopoverTrigger zaten bir <button> render ettiği için iç içe buton
            // geçersiz DOM olurdu. stopPropagation ile tıklama popover'ı açmaz.
            <span
              role="button"
              tabIndex={-1}
              aria-label="Seçimi temizle"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onChange("");
              }}
              className="rounded-sm p-0.5 text-muted-foreground opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </span>
          )}
          <ChevronsUpDown className="h-4 w-4 opacity-50" />
        </span>
      </PopoverTrigger>
      {/* Tetikleyici alanla aynı genişlikte açılır — dar alanlarda (ör. dialog
          içindeki form) sağa taşmayı önler. collisionAvoidance side:"none" →
          menü her zaman aşağı açılır (yer olmasa bile yukarı çevrilmez); align
          "shift" ile yatayda ekran içinde tutulur. Kompakt bağlamda (hızlı
          popup'lar) portallanan içeriğe compact-forms eklenir ki menü öğeleri
          de popup ile aynı küçük fontta olsun. */}
      <PopoverContent
        className={cn(
          "w-[var(--anchor-width)] min-w-56 p-0",
          density === "compact" && "compact-forms"
        )}
        align="start"
        side={side}
        collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
      >
        <div className="p-1.5">
          {/* Odak bilerek `autoFocus` İLE VERİLMEZ: React onu popup ilk takıldığı
              anda (konumlandırıcı henüz `position:absolute; top:0; left:0` iken)
              preventScroll'suz uygular → tarayıcı odaklanan kutuyu göstermek için
              PENCEREYİ EN ÜSTE kaydırıyordu (kaydırılmış sayfada her açılışta).
              Odağı Base UI'ın Popup'ı verir: bir sonraki karede, popup
              konumlandıktan sonra ilk odaklanabilir öğeye (bu arama kutusu) —
              dokunmayla açılışta ise popup'ın kendisine (mobilde klavye açılmaz). */}
          <Input
            placeholder={searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {onCreateNew && (
          // "Yeni ... Ekle" listenin İLK sırasında (gerçek kayıtlardan önce).
          <>
            <div className="p-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onCreateNew();
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-primary hover:bg-accent/50"
              >
                <Plus className="h-4 w-4" />
                {createNewLabel ?? "Yeni Ekle"}
              </button>
            </div>
            <div className="h-px bg-border" />
          </>
        )}
        <div className="max-h-56 overflow-y-auto p-1">
          {filtered.length === 0 && (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">
              {emptyText}
            </p>
          )}
          {filtered.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={cn(
                // Üzerine gelince yarı-şeffaf yeşil vurgu (accent/50) — net/opak
                // yeşil yerine daha yumuşak. Metin rengi değişmez (şeffaf zemin
                // üstünde varsayılan metin daha okunaklı).
                "dropdown-animated-item flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50",
                option.value === value && "bg-accent/50"
              )}
            >
              <Check
                className={cn(
                  "h-4 w-4 shrink-0",
                  option.value === value ? "opacity-100" : "opacity-0"
                )}
              />
              <span className="truncate">{option.label}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
