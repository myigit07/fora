"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The currency catalog (CurrencyOption) is a GLOBAL,
// admin-managed list mirroring the expense-item / apartment-type / facade
// catalogs: items are never deleted, only deactivated. It is the source for the
// Firma Kartı bank-account "Para birimi" dropdown (Step 5).

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  type ManagedListConfig,
} from "./managed-list-service";

const CONFIG: ManagedListConfig = {
  noun: "para birimi",
  auditEntityType: "CURRENCY",
};

export async function createCurrencyOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("currencyOption", CONFIG, formData);
}

export async function toggleCurrencyOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("currencyOption", CONFIG, formData);
}

export async function reorderCurrencyOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("currencyOption", CONFIG, formData);
}
