"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The store-feature catalog (StoreFeatureOption) is a
// COMPANY-SCOPED, admin-managed list mirroring the other catalogs: items are
// never deleted, only deactivated. It is the source for the Proje Kartı "Dükkan
// özellikleri" checkbox list and feeds the contract {#dukkan_ozellikleri} loop.
// supportsNameRu enables the optional "Rusça Adı" + "İngilizce Adı" columns
// (→ {ozellik_adi_ru} / {ozellik_adi_en}).

import type { AdminActionState } from "./actions";
import {
  createManagedListItem,
  toggleManagedListItem,
  reorderManagedListItem,
  updateManagedListItemLocalizedName,
  type ManagedListConfig,
} from "./managed-list-service";

const CONFIG: ManagedListConfig = {
  noun: "dükkan özelliği",
  auditEntityType: "STORE_FEATURE",
  supportsNameRu: true,
};

export async function createStoreFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("storeFeatureOption", CONFIG, formData);
}

export async function toggleStoreFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("storeFeatureOption", CONFIG, formData);
}

export async function reorderStoreFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("storeFeatureOption", CONFIG, formData);
}

export async function updateStoreFeatureOptionNameRuAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemLocalizedName("storeFeatureOption", CONFIG, "nameRu", formData);
}

export async function updateStoreFeatureOptionNameEnAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemLocalizedName("storeFeatureOption", CONFIG, "nameEn", formData);
}
