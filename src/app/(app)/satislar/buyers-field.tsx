"use client";

import { X } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { Combobox, type ComboboxOption } from "@/components/combobox";
import { formatPhoneForDisplay, phoneSearchDigits } from "@/lib/phone";
import {
  equalOwnershipSplit,
  ownershipSharesError,
  redistributeOwnership,
} from "@/lib/contract/ownership-split";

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

/**
 * Alıcı ekle — paylar otomatikse (eşit/boş) yeni sayıya göre yeniden eşit
 * bölünür; kullanıcı elle değiştirdiyse korunur, yeni alıcı boş başlar.
 * Seçim kutusu ve "Yeni Müşteri Ekle" hızlı ekleme aynı yardımcıyı kullanır.
 */
export function withBuyerAdded(current: BuyerValue[], customerId: string): BuyerValue[] {
  if (!customerId || current.some((b) => b.customerId === customerId)) return current;
  const next = [...current, { customerId }];
  const shares = redistributeOwnership(
    current.map((b) => b.ownershipPercent),
    next.map((_, i) => (i < current.length ? i : -1))
  );
  return next.map((b, i) => ({ customerId: b.customerId, ownershipPercent: shares[i] }));
}

/** Alıcı çıkar — aynı otomatik/elle kuralıyla. */
export function withBuyerRemoved(current: BuyerValue[], index: number): BuyerValue[] {
  const keep = current.map((_, i) => i).filter((i) => i !== index);
  const shares = redistributeOwnership(
    current.map((b) => b.ownershipPercent),
    keep
  );
  return keep.map((pi, i) => ({ customerId: current[pi].customerId, ownershipPercent: shares[i] }));
}

// Contract-level buyer selector (v2). The buyer list applies uniformly to every
// daire in the contract and is a plain ordered list — there is NO user-facing
// "primary" buyer. Mülkiyet payı yalnız bilgi amaçlıdır (finansal hesaba girmez)
// ama 2+ alıcıda eşit bölüşümle ön-doldurulur ve toplam tam %100 olmalıdır
// (src/lib/contract/ownership-split.ts; sunucu da doğrular). Order = add order.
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

  function setPercent(index: number, pct: number | undefined) {
    onChange(selected.map((b, i) => (i === index ? { ...b, ownershipPercent: pct } : b)));
  }

  function resetEqual() {
    const eq = equalOwnershipSplit(selected.length);
    onChange(selected.map((b, i) => ({ customerId: b.customerId, ownershipPercent: eq[i] })));
  }

  const available = customers.filter((c) => !selectedIds.has(c.id));

  const multi = selected.length >= 2;
  const sharesError = multi ? ownershipSharesError(selected.map((b) => b.ownershipPercent)) : null;
  const pctSum = selected.reduce(
    (s, b) => s + (b.ownershipPercent != null && Number.isFinite(b.ownershipPercent) ? b.ownershipPercent : 0),
    0
  );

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
                      emptyAsNaN
                      value={b.ownershipPercent}
                      onChange={(v) => setPercent(i, Number.isFinite(v) ? v : undefined)}
                      aria-label={`${nameOf(b.customerId)} mülkiyet payı (%)`}
                      className="h-6 px-1.5 text-right text-xs"
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">%</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => onChange(withBuyerRemoved(selected, i))}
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
          <span className={sharesError ? "text-danger-text" : "text-muted-foreground"}>
            Pay toplamı: %{(Math.round(pctSum * 100) / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} (toplam %100 olmalı; bilgi amaçlı)
          </span>
          <button
            type="button"
            onClick={resetEqual}
            className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Eşit böl
          </button>
        </div>
      )}
      {/* Canlı pay hatası (her değişiklikte güncel). Form hatası (FormMessage)
          gösterilirken tekrar etmesin diye yalnız `invalid` değilken. */}
      {multi && sharesError && !invalid && (
        <p className="text-xs text-danger-text">{sharesError}</p>
      )}

      <Combobox
        options={available.map(customerComboboxOption)}
        value=""
        onChange={(v) => onChange(withBuyerAdded(selected, v))}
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
