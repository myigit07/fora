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
  updateManagedListItemLocalizedName,
  type ManagedListConfig,
} from "./managed-list-service";

// supportsNameRu enables the optional "Rusça Adı" + "İngilizce Adı" columns/inputs
// (→ contract {esya_adi_ru} / {esya_adi_en}).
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
  return updateManagedListItemLocalizedName("apartmentFeatureOption", CONFIG, "nameRu", formData);
}

export async function updateApartmentFeatureOptionNameEnAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemLocalizedName("apartmentFeatureOption", CONFIG, "nameEn", formData);
}
