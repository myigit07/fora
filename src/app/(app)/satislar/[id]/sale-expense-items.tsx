"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Money } from "@/components/ui/money";
import { currencySymbol } from "@/lib/money";
import { EXPENSE_PAYER_LABELS, EXPENSE_PAYERS } from "@/lib/labels";
import { withCurrent } from "@/lib/with-current";
import { addSaleExpenseItem, deleteSaleExpenseItem } from "./actions";

type ExpenseItemRow = {
  id: string;
  expenseItem: string;
  payer: string;
  amountEur: number;
};

export function SaleExpenseItems({
  saleId,
  items,
  expenseOptions,
  canEdit,
  currency = "EUR",
}: {
  saleId: string;
  items: ExpenseItemRow[];
  expenseOptions: string[];
  canEdit: boolean;
  /** Sözleşme para birimi (masraf tutarları bu birimde). */
  currency?: string;
}) {
  const router = useRouter();
  const [expenseItem, setExpenseItem] = useState("");
  const [payer, setPayer] = useState<string>("ALICI");
  const [amount, setAmount] = useState(0);
  const [isAdding, setIsAdding] = useState(false);

  async function handleAdd() {
    if (!expenseItem) {
      toast.error("Masraf kalemi seçiniz.");
      return;
    }
    if (!(amount > 0)) {
      toast.error("Tutar pozitif olmalıdır.");
      return;
    }
    setIsAdding(true);
    const result = await addSaleExpenseItem(saleId, {
      expenseItem,
      payer: payer as "ALICI" | "SATICI",
      amountEur: amount,
    });
    setIsAdding(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Masraf kalemi eklendi.");
    setExpenseItem("");
    setPayer("ALICI");
    setAmount(0);
    router.refresh();
  }

  async function handleRemove(id: string) {
    const result = await deleteSaleExpenseItem(id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Masraf kalemi silindi.");
    router.refresh();
  }

  return (
    <section className="card-surface p-4">
      <h2 className="mb-3 text-sm font-semibold text-foreground">
        Masraf Kalemleri
      </h2>

      {items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Henüz masraf kalemi eklenmemiş"
          description={
            canEdit
              ? "Aşağıdan masraf kalemi ekleyebilirsiniz."
              : "Bu satış için kayıtlı masraf kalemi bulunmuyor."
          }
        />
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{item.expenseItem}</span>
                <Badge variant="outline">
                  {EXPENSE_PAYER_LABELS[item.payer] ?? item.payer}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                <Money value={item.amountEur} currency={currency} className="text-sm font-semibold" />
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => handleRemove(item.id)}
                    aria-label="Masraf kalemini sil"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="mt-3 grid gap-2 rounded-lg border border-dashed p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Masraf Kalemi</label>
            <Select value={expenseItem} onValueChange={(v) => setExpenseItem(v ?? "")}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Kalem seçin">
                  {(v: string) => (v ? v : "Kalem seçin")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {withCurrent(expenseOptions, expenseItem).length === 0 ? (
                  <SelectItem value="__none__" disabled>
                    Kalem yok
                  </SelectItem>
                ) : (
                  withCurrent(expenseOptions, expenseItem).map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Kim Öder</label>
            <Select value={payer} onValueChange={(v) => setPayer(v ?? "ALICI")}>
              <SelectTrigger className="w-32">
                <SelectValue>
                  {(v: string) => EXPENSE_PAYER_LABELS[v] ?? v}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {EXPENSE_PAYERS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {EXPENSE_PAYER_LABELS[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Tutar ({currencySymbol(currency)})</label>
            <div className="w-32">
              <NumberInput decimals={2} value={amount} onChange={setAmount} />
            </div>
          </div>
          <Button type="button" onClick={handleAdd} disabled={isAdding} loading={isAdding}>
            <Plus className="h-4 w-4" />
            Ekle
          </Button>
        </div>
      )}
    </section>
  );
}
