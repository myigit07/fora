"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createExpenseItemTypeAction,
  toggleExpenseItemTypeAction,
  reorderExpenseItemTypeAction,
} from "./expense-items-actions";

// Backward-compatible alias — admin-client.tsx imports this type.
export type ExpenseItemData = ManagedListItemData;

export function ExpenseItemsSection({
  items,
  companyId,
}: {
  items: ExpenseItemData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Masraf Kalemleri"
      description="Satış Kartı için ortak masraf kalemi listesi. Kalemler silinmez, yalnızca pasifleştirilir — geçmiş veri bütünlüğü korunur."
      addPlaceholder="Yeni masraf kalemi"
      itemNoun="Masraf kalemi"
      items={items}
      companyId={companyId}
      createAction={createExpenseItemTypeAction}
      toggleAction={toggleExpenseItemTypeAction}
      reorderAction={reorderExpenseItemTypeAction}
    />
  );
}
