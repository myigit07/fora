"use client";

import { X } from "lucide-react";
import { Combobox } from "@/components/combobox";

type UserOption = { id: string; name: string };

// Çoklu satış temsilcisi seçimi (İlk Satış Temsilcisi, Sözleşme sihirbazı): seçilenler
// chip olarak listelenir (× ile çıkarılır), altındaki arama kutusu henüz seçilmemiş
// kullanıcıları ekler. `options` yalnız AKTİF kullanıcılardır (yeni atama kuralı).
export function SalesRepMultiSelect({
  options,
  value,
  onChange,
  createNewLabel,
  onCreateNew,
}: {
  options: UserOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  createNewLabel?: string;
  onCreateNew?: () => void;
}) {
  const byId = new Map(options.map((o) => [o.id, o]));
  const remaining = options.filter((o) => !value.includes(o.id));

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pl-2.5 pr-1 text-sm"
            >
              {byId.get(id)?.name ?? "—"}
              <button
                type="button"
                aria-label={`${byId.get(id)?.name ?? "Temsilci"} çıkar`}
                onClick={() => onChange(value.filter((v) => v !== id))}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Combobox
        options={remaining.map((o) => ({ value: o.id, label: o.name }))}
        value=""
        onChange={(id) => {
          if (id && !value.includes(id)) onChange([...value, id]);
        }}
        placeholder={value.length > 0 ? "Başka temsilci ekle" : "Satış temsilcisi seçin"}
        searchPlaceholder="Kullanıcı ara..."
        emptyText="Eklenecek aktif kullanıcı yok."
        createNewLabel={createNewLabel}
        onCreateNew={onCreateNew}
      />
    </div>
  );
}
