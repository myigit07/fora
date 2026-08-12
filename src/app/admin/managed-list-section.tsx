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
  isActive: boolean;
  sortOrder: number;
};

type CatalogAction = (
  prevState: AdminActionState,
  formData: FormData
) => Promise<AdminActionState>;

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

function ManagedListRow({
  item,
  isFirst,
  isLast,
  companyId,
  itemNoun,
  toggleAction,
  reorderAction,
  onChanged,
}: {
  item: ManagedListItemData;
  isFirst: boolean;
  isLast: boolean;
  companyId: string;
  itemNoun: string;
  toggleAction: CatalogAction;
  reorderAction: CatalogAction;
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
      <td className="p-2">
        <Badge variant={item.isActive ? "default" : "outline"}>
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
  onAdded,
}: {
  companyId: string;
  itemNoun: string;
  placeholder: string;
  createAction: CatalogAction;
  onAdded: () => void;
}) {
  const [state, formAction] = useActionState(createAction, initialState);
  const [name, setName] = useState("");

  useEffect(() => {
    if (state.success) {
      toast.success(`${itemNoun} eklendi.`);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName("");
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
}) {
  const router = useRouter();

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
              <th className="p-2 font-medium">Durum</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="p-3 text-center text-muted-foreground">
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
        onAdded={() => router.refresh()}
      />
    </section>
  );
}
