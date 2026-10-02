"use client";

import { X } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { Combobox, type ComboboxOption } from "@/components/combobox";
import { formatPhoneForDisplay, phoneSearchDigits } from "@/lib/phone";

export type BuyerValue = { customerId: string; ownershipPercent?: number };
export type CustomerOption = { id: string; name: string; phone: string | null };

/**
 * Alıcı seçim kutusu seçeneği: "Ad — telefon" (biçimli). Telefon rakamlarla da
 * aranabilir (biçimden bağımsız). Sihirbaz, Daire Ekle/Satış düzenleme ve
 * Sözleşmeyi Düzenle aynı yardımcıyı kullanır.
 */
export function customerComboboxOption(c: CustomerOption): ComboboxOption {
  const phone = formatPhoneForDisplay(c.phone);
  return {
    value: c.id,
    label: phone ? `${c.name} — ${phone}` : c.name,
    digitKeywords: phoneSearchDigits(c.phone) || undefined,
  };
}

// Even split shown when no explicit percentages are set (2 decimals for display).
function evenSplit(count: number) {
  return count > 0 ? Math.round((100 / count) * 100) / 100 : 0;
}

// Contract-level buyer selector (v2). The buyer list applies uniformly to every
// daire in the contract and is a plain ordered list — there is NO user-facing
// "primary" buyer. (Internally the first buyer is mirrored onto Sale.customerId as
// a deprecated bridge, but that is never surfaced or chosen here.) ownershipPercent
// is optional, display-only. Order is preserved (add order).
export function BuyersField({
  value,
  onChange,
  customers,
  onCreateNew,
  invalid,
}: {
  value: BuyerValue[];
  onChange: (next: BuyerValue[]) => void;
  customers: CustomerOption[];
  onCreateNew: () => void;
  invalid?: boolean;
}) {
  const selected = value ?? [];
  const selectedIds = new Set(selected.map((b) => b.customerId));
  const nameOf = (id: string) => customers.find((c) => c.id === id)?.name ?? id;

  function add(customerId: string) {
    if (!customerId || selectedIds.has(customerId)) return;
    onChange([...selected, { customerId }]);
  }

  function removeAt(index: number) {
    onChange(selected.filter((_, i) => i !== index));
  }

  function setPercent(index: number, pct: number | undefined) {
    onChange(selected.map((b, i) => (i === index ? { ...b, ownershipPercent: pct } : b)));
  }

  function clearPercents() {
    onChange(selected.map((b) => ({ customerId: b.customerId })));
  }

  const available = customers.filter((c) => !selectedIds.has(c.id));

  const multi = selected.length >= 2;
  const anyPct = selected.some((b) => b.ownershipPercent != null);
  const pctSum = selected.reduce((s, b) => s + (b.ownershipPercent ?? 0), 0);
  const even = evenSplit(selected.length);

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((b, i) => (
            <span
              key={b.customerId}
              className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 py-1 pl-3 pr-1 text-sm"
            >
              <span className="font-medium">{nameOf(b.customerId)}</span>
              {multi && (
                <span className="inline-flex items-center gap-0.5">
                  <span className="w-16">
                    <NumberInput
                      decimals={2}
                      value={b.ownershipPercent}
                      onChange={(v) => setPercent(i, v == null || Number.isNaN(v) ? undefined : v)}
                      placeholder={String(even)}
                      className="h-6 px-1.5 text-right text-xs"
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">%</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => removeAt(i)}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-danger-text"
                aria-label="Alıcıyı kaldır"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {multi && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {anyPct ? (
            <>
              <span className="text-muted-foreground">
                Pay toplamı: %{Math.round(pctSum * 100) / 100} (bilgilendirme amaçlı)
              </span>
              <button
                type="button"
                onClick={clearPercents}
                className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Eşit böl (%{even})
              </button>
            </>
          ) : (
            <span className="text-muted-foreground">
              Pay yüzdesi girilmedi — eşit bölünecek (%{even} her alıcı). İsterseniz
              tek tek girebilirsiniz (bilgilendirme amaçlı).
            </span>
          )}
        </div>
      )}

      <Combobox
        options={available.map(customerComboboxOption)}
        value=""
        onChange={(v) => add(v)}
        placeholder={selected.length === 0 ? "Alıcı seçin" : "Alıcı ekle"}
        searchPlaceholder="Müşteri ara..."
        createNewLabel="Yeni Müşteri Ekle"
        onCreateNew={onCreateNew}
        // Yukarı açılır — sihirbazda alıcı listesi aşağıdaki içeriği itip sayfayı
        // uzatmasın diye (bkz. Combobox `side`).
        side="top"
        className={invalid ? "border-danger-border ring-1 ring-danger-border" : undefined}
      />
    </div>
  );
}
