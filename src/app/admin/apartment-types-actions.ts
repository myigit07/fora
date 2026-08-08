"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The apartment-type catalog (ApartmentTypeOption) is
// a GLOBAL, admin-managed list mirroring the expense-item catalog: items are
// never deleted, only deactivated. It is the source for the Daire Kartı "Tip"
// field (Step 4) and a project's computed "Daire tipi kırılımı".

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  type ManagedListConfig,
} from "./managed-list-service";

const CONFIG: ManagedListConfig = {
  noun: "daire tipi",
  auditEntityType: "APARTMENT_TYPE",
};

export async function createApartmentTypeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("apartmentTypeOption", CONFIG, formData);
}

export async function toggleApartmentTypeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("apartmentTypeOption", CONFIG, formData);
}

export async function reorderApartmentTypeOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("apartmentTypeOption", CONFIG, formData);
}
