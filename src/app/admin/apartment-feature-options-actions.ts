"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The apartment-feature catalog (ApartmentFeatureOption)
// is a COMPANY-SCOPED, admin-managed list mirroring the other four catalogs:
// items are never deleted, only deactivated. It is the source for the new-sale
// form's required "Daire Özellikleri" multi-select and the Satış Kartı editor.

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  updateManagedListItemNameRu,
  type ManagedListConfig,
} from "./managed-list-service";

// supportsNameRu enables the optional "Rusça Adı" column/inputs — this is the
// only catalog with a nameRu column (→ contract {esya_adi_ru}).
const CONFIG: ManagedListConfig = {
  noun: "daire özelliği",
  auditEntityType: "APARTMENT_FEATURE",
  supportsNameRu: true,
};

export async function createApartmentFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("apartmentFeatureOption", CONFIG, formData);
}

export async function toggleApartmentFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("apartmentFeatureOption", CONFIG, formData);
}

export async function reorderApartmentFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("apartmentFeatureOption", CONFIG, formData);
}

export async function updateApartmentFeatureOptionNameRuAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemNameRu("apartmentFeatureOption", CONFIG, formData);
}
