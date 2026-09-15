"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFormItemId } from "@/components/ui/form";
import { NO_FEATURES_VALUE } from "./apartment-features";

// Required multi-select for a sale's "Daire Özellikleri". The first row is "Yok"
// (no features), mutually exclusive with the real options: picking "Yok" clears
// the rest, and picking any real feature deselects "Yok" (a standard
// "none of the above" pattern). The selected value is an array of catalog option
// NAMES; "Yok" is represented by the NO_FEATURES_VALUE sentinel, mapped to an
// empty array only at storage time (see toStoredApartmentFeatures).
export function ApartmentFeatureMultiSelect({
  options,
  value,
  onChange,
  invalid,
}: {
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const formItemId = useFormItemId();

  const isNone = value.includes(NO_FEATURES_VALUE);
  const realSelected = useMemo(
    () => value.filter((v) => v !== NO_FEATURES_VALUE),
    [value]
  );

  // Show catalog options plus any already-selected value that isn't in the active
  // catalog anymore (a deactivated-but-stored feature) so nothing is hidden.
  const displayOptions = useMemo(() => {
    const seen = new Set(options);
    const extras = realSelected.filter((v) => !seen.has(v));
    return [...options, ...extras];
  }, [options, realSelected]);

  function toggleFeature(name: string) {
    const set = new Set(realSelected);
    if (set.has(name)) set.delete(name);
    else set.add(name);
    // Adding/removing a real feature always drops the "Yok" sentinel.
    onChange([...set]);
  }

  function selectNone() {
    onChange(isNone ? [] : [NO_FEATURES_VALUE]);
  }

  const summary = isNone
    ? "Yok"
    : realSelected.length === 0
      ? "Seçiniz"
      : realSelected.length <= 2
        ? realSelected.join(", ")
        : `${realSelected.length} özellik seçildi`;

  const isEmpty = !isNone && realSelected.length === 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            id={formItemId}
            className={cn(
              "border-input flex h-8 w-full items-center justify-between rounded-md border bg-transparent px-2.5 text-sm shadow-xs",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              invalid && "border-destructive",
              isEmpty && "text-muted-foreground"
            )}
          />
        }
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </PopoverTrigger>
      <PopoverContent className="w-72 max-w-[90vw] p-1" align="start">
        <div className="max-h-64 overflow-y-auto">
          <button
            type="button"
            onClick={selectNone}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
          >
            <span
              className={cn(
                "flex h-4 w-4 items-center justify-center rounded-sm border",
                isNone
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input"
              )}
            >
              {isNone && <Check className="h-3 w-3" />}
            </span>
            <span className="font-medium">Yok</span>
          </button>

          <div className="my-1 h-px bg-border" />

          {displayOptions.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              Aktif daire özelliği tanımlı değil.
            </p>
          ) : (
            displayOptions.map((name) => {
              const checked = realSelected.includes(name);
              return (
                <label
                  key={name}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggleFeature(name)}
                  />
                  <span>{name}</span>
                </label>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
