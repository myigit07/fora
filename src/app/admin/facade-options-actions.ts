"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The facade catalog (FacadeOption) is a GLOBAL,
// admin-managed list mirroring the expense-item / apartment-type catalogs: items
// are never deleted, only deactivated. It is the source for the Daire Kartı
// "Cephe" dropdown (Step 4).

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  type ManagedListConfig,
} from "./managed-list-service";

const CONFIG: ManagedListConfig = {
  noun: "cephe",
  auditEntityType: "FACADE",
};

export async function createFacadeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("facadeOption", CONFIG, formData);
}

export async function toggleFacadeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("facadeOption", CONFIG, formData);
}

export async function reorderFacadeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("facadeOption", CONFIG, formData);
}
