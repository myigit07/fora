"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { AdminActionState } from "./actions";

// Generic UI for a company-scoped /admin managed catalog (Masraf Kalemleri,
// Daire Tipleri, ...). The three server actions are passed in so the exact same
// UI drives any catalog — see expense-items-section.tsx / apartment-type-
// options-section.tsx for the thin wrappers. Every form carries the target
// companyId (auth is via the admin session cookie, no secret in the DOM).

export type ManagedListItemData = {
  id: string;
  name: string;
  // Optional translated names (Russian / English) — only present for catalogs
  // that opt in via `secondaryFields`. Undefined/null for all others.
  nameRu?: string | null;
  nameEn?: string | null;
  isActive: boolean;
  sortOrder: number;
};

type CatalogAction = (
  prevState: AdminActionState,
  formData: FormData
) => Promise<AdminActionState>;

// Opt-in translated-name fields ("Rusça Adı", "İngilizce Adı" for the three
// feature catalogs). Each one adds a column with an inline editor + an input on
// the add form. Catalogs that don't pass any are entirely unaffected.
export type SecondaryFieldConfig = {
  // Form field + item property the value is read from / submitted as.
  field: "nameRu" | "nameEn";
  label: string;
  addPlaceholder: string;
  updateAction: CatalogAction;
};

const initialState: AdminActionState = {};

function SubmitButton({
  label,
  pendingLabel,
  variant,
  size = "sm",
  disabled,
}: {
  label: string;
  pendingLabel: string;
  variant?: "default" | "outline" | "ghost";
  size?: "sm" | "default";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size={size} variant={variant} disabled={pending || disabled}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

function ReorderButton({ label, disabled }: { label: string; disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="sm"
      variant="ghost"
      className="h-7 w-7 p-0"
      disabled={pending || disabled}
      aria-label={label}
    >
      {label}
    </Button>
  );
}

// Inline editor for a row's translated name (Rusça / İngilizce Adı). Submits
// {companyId, id, <field>}; a blank value clears it.
function SecondaryFieldCell({
  item,
  companyId,
  secondaryField,
  onChanged,
}: {
  item: ManagedListItemData;
  companyId: string;
  secondaryField: SecondaryFieldConfig;
  onChanged: () => void;
}) {
  const [state, formAction] = useActionState(secondaryField.updateAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success(`${secondaryField.label} güncellendi.`);
      onChanged();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <td className="p-2">
      <form action={formAction} className="flex items-center gap-1">
        <input type="hidden" name="companyId" value={companyId} />
        <input type="hidden" name="id" value={item.id} />
        <Input
          // Remount when the saved value changes (after a successful save +
          // router.refresh) so the uncontrolled input re-initialises with the new
          // defaultValue instead of Base UI warning that an uncontrolled field's
          // default changed after mount. Stable during typing (item.nameRu is
          // unchanged until save), so it never interrupts editing.
          key={item[secondaryField.field] ?? ""}
          name={secondaryField.field}
          defaultValue={item[secondaryField.field] ?? ""}
          placeholder={secondaryField.addPlaceholder}
          className="h-8 max-w-[12rem]"
        />
        <SubmitButton label="Kaydet" pendingLabel="..." variant="outline" />
      </form>
    </td>
  );
}

function ManagedListRow({
  item,
  isFirst,
  isLast,
  companyId,
  itemNoun,
  toggleAction,
  reorderAction,
  secondaryFields,
  onChanged,
}: {
  item: ManagedListItemData;
  isFirst: boolean;
  isLast: boolean;
  companyId: string;
  itemNoun: string;
  toggleAction: CatalogAction;
  reorderAction: CatalogAction;
  secondaryFields: SecondaryFieldConfig[];
  onChanged: () => void;
}) {
  const [reorderState, reorderFormAction] = useActionState(reorderAction, initialState);
  const [toggleState, toggleFormAction] = useActionState(toggleAction, initialState);

  useEffect(() => {
    if (reorderState.success) {
      onChanged();
    } else if (reorderState.error) {
      toast.error(reorderState.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reorderState]);

  useEffect(() => {
    if (toggleState.success) {
      toast.success(`${itemNoun} güncellendi.`);
      onChanged();
    } else if (toggleState.error) {
      toast.error(toggleState.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleState]);

  return (
    <tr className="border-t">
      <td className="p-2">
        <div className="flex items-center gap-0.5">
          <form action={reorderFormAction}>
            <input type="hidden" name="companyId" value={companyId} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="direction" value="up" />
            <ReorderButton label="↑" disabled={isFirst} />
          </form>
          <form action={reorderFormAction}>
            <input type="hidden" name="companyId" value={companyId} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="direction" value="down" />
            <ReorderButton label="↓" disabled={isLast} />
          </form>
        </div>
      </td>
      <td className="p-2">{item.name}</td>
      {secondaryFields.map((f) => (
        <SecondaryFieldCell
          key={f.field}
          item={item}
          companyId={companyId}
          secondaryField={f}
          onChanged={onChanged}
        />
      ))}
      <td className="p-2">
        <Badge variant={item.isActive ? "success" : "neutral"}>
          {item.isActive ? "Aktif" : "Pasif"}
        </Badge>
      </td>
      <td className="p-2 text-right">
        <form action={toggleFormAction}>
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="isActive" value={(!item.isActive).toString()} />
          <SubmitButton
            label={item.isActive ? "Pasifleştir" : "Aktifleştir"}
            pendingLabel="Kaydediliyor..."
            variant="outline"
          />
        </form>
      </td>
    </tr>
  );
}

function AddItemForm({
  companyId,
  itemNoun,
  placeholder,
  createAction,
  secondaryFields,
  onAdded,
}: {
  companyId: string;
  itemNoun: string;
  placeholder: string;
  createAction: CatalogAction;
  secondaryFields: SecondaryFieldConfig[];
  onAdded: () => void;
}) {
  const [state, formAction] = useActionState(createAction, initialState);
  const [name, setName] = useState("");
  const [translations, setTranslations] = useState<Record<string, string>>({});

  useEffect(() => {
    if (state.success) {
      toast.success(`${itemNoun} eklendi.`);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName("");
      setTranslations({});
      onAdded();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <Input
        name="name"
        placeholder={placeholder}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="h-8 max-w-xs"
        required
      />
      {secondaryFields.map((f) => (
        <Input
          key={f.field}
          name={f.field}
          placeholder={f.addPlaceholder}
          value={translations[f.field] ?? ""}
          onChange={(e) => setTranslations((t) => ({ ...t, [f.field]: e.target.value }))}
          className="h-8 max-w-xs"
        />
      ))}
      <SubmitButton label="Ekle" pendingLabel="Ekleniyor..." />
    </form>
  );
}

export function ManagedListSection({
  title,
  description,
  addPlaceholder,
  itemNoun,
  items,
  companyId,
  createAction,
  toggleAction,
  reorderAction,
  secondaryFields = [],
}: {
  title: string;
  description: string;
  addPlaceholder: string;
  itemNoun: string;
  items: ManagedListItemData[];
  companyId: string;
  createAction: CatalogAction;
  toggleAction: CatalogAction;
  reorderAction: CatalogAction;
  secondaryFields?: SecondaryFieldConfig[];
}) {
  const router = useRouter();
  const columnCount = 4 + secondaryFields.length;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">
          {title} ({items.length})
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>

      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2 font-medium">Sıra</th>
              <th className="p-2 font-medium">Ad</th>
              {secondaryFields.map((f) => (
                <th key={f.field} className="p-2 font-medium">
                  {f.label}
                </th>
              ))}
              <th className="p-2 font-medium">Durum</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td
                  colSpan={columnCount}
                  className="p-3 text-center text-muted-foreground"
                >
                  Henüz kayıt yok.
                </td>
              </tr>
            )}
            {items.map((item, index) => (
              <ManagedListRow
                key={item.id}
                item={item}
                isFirst={index === 0}
                isLast={index === items.length - 1}
                companyId={companyId}
                itemNoun={itemNoun}
                toggleAction={toggleAction}
                reorderAction={reorderAction}
                secondaryFields={secondaryFields}
                onChanged={() => router.refresh()}
              />
            ))}
          </tbody>
        </table>
      </div>

      <AddItemForm
        companyId={companyId}
        itemNoun={itemNoun}
        placeholder={addPlaceholder}
        createAction={createAction}
        secondaryFields={secondaryFields}
        onAdded={() => router.refresh()}
      />
    </section>
  );
}
