"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The expense-item catalog (ExpenseItemType) is a
// GLOBAL, admin-managed list: items are never deleted, only deactivated.

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  type ManagedListConfig,
} from "./managed-list-service";

const CONFIG: ManagedListConfig = {
  noun: "masraf kalemi",
  auditEntityType: "EXPENSE_ITEM",
};

export async function createExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("expenseItemType", CONFIG, formData);
}

export async function toggleExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("expenseItemType", CONFIG, formData);
}

export async function reorderExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("expenseItemType", CONFIG, formData);
}
