"use server";

// Thin per-model wrappers over the shared managed-list logic (see
// managed-list-service.ts). The site-feature catalog (SiteFeatureOption) is a
// COMPANY-SCOPED, admin-managed list mirroring the other catalogs: items are
// never deleted, only deactivated. It is the source for the Proje Kartı "Site
// özellikleri" checkbox list and feeds the contract {#site_ozellikleri} loop.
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
  noun: "site özelliği",
  auditEntityType: "SITE_FEATURE",
  supportsNameRu: true,
};

export async function createSiteFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return createManagedListItem("siteFeatureOption", CONFIG, formData);
}

export async function toggleSiteFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return toggleManagedListItem("siteFeatureOption", CONFIG, formData);
}

export async function reorderSiteFeatureOptionAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return reorderManagedListItem("siteFeatureOption", CONFIG, formData);
}

export async function updateSiteFeatureOptionNameRuAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemLocalizedName("siteFeatureOption", CONFIG, "nameRu", formData);
}

export async function updateSiteFeatureOptionNameEnAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  return updateManagedListItemLocalizedName("siteFeatureOption", CONFIG, "nameEn", formData);
}
