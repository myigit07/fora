"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  createExpenseItemTypeAction,
  toggleExpenseItemTypeAction,
  reorderExpenseItemTypeAction,
} from "./expense-items-actions";
import type { AdminActionState } from "./actions";

export type ExpenseItemData = {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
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

function ReorderButton({
  label,
  disabled,
}: {
  label: string;
  disabled: boolean;
}) {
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

function ExpenseItemRow({
  item,
  isFirst,
  isLast,
  secret,
  onChanged,
}: {
  item: ExpenseItemData;
  isFirst: boolean;
  isLast: boolean;
  secret: string;
  onChanged: () => void;
}) {
  const [reorderState, reorderAction] = useActionState(
    reorderExpenseItemTypeAction,
    initialState
  );
  const [toggleState, toggleAction] = useActionState(
    toggleExpenseItemTypeAction,
    initialState
  );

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
      toast.success("Masraf kalemi güncellendi.");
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
          <form action={reorderAction}>
            <input type="hidden" name="secret" value={secret} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="direction" value="up" />
            <ReorderButton label="↑" disabled={isFirst} />
          </form>
          <form action={reorderAction}>
            <input type="hidden" name="secret" value={secret} />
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
        <form action={toggleAction}>
          <input type="hidden" name="secret" value={secret} />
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

function AddExpenseItemForm({
  secret,
  onAdded,
}: {
  secret: string;
  onAdded: () => void;
}) {
  const [state, action] = useActionState(createExpenseItemTypeAction, initialState);
  const [name, setName] = useState("");

  useEffect(() => {
    if (state.success) {
      toast.success("Masraf kalemi eklendi.");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName("");
      onAdded();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="secret" value={secret} />
      <Input
        name="name"
        placeholder="Yeni masraf kalemi"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="h-8 max-w-xs"
        required
      />
      <SubmitButton label="Ekle" pendingLabel="Ekleniyor..." />
    </form>
  );
}

export function ExpenseItemsSection({
  items,
  secret,
}: {
  items: ExpenseItemData[];
  secret: string;
}) {
  const router = useRouter();

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Masraf Kalemleri ({items.length})</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Satış Kartı için ortak masraf kalemi listesi. Kalemler silinmez, yalnızca
          pasifleştirilir — geçmiş veri bütünlüğü korunur.
        </p>
      </div>

      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2 font-medium">Sıra</th>
              <th className="p-2 font-medium">Kalem</th>
              <th className="p-2 font-medium">Durum</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="p-3 text-center text-muted-foreground">
                  Henüz masraf kalemi yok.
                </td>
              </tr>
            )}
            {items.map((item, index) => (
              <ExpenseItemRow
                key={item.id}
                item={item}
                isFirst={index === 0}
                isLast={index === items.length - 1}
                secret={secret}
                onChanged={() => router.refresh()}
              />
            ))}
          </tbody>
        </table>
      </div>

      <AddExpenseItemForm secret={secret} onAdded={() => router.refresh()} />
    </section>
  );
}
