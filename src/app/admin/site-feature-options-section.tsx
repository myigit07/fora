"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createSiteFeatureOptionAction,
  toggleSiteFeatureOptionAction,
  reorderSiteFeatureOptionAction,
  updateSiteFeatureOptionNameRuAction,
} from "./site-feature-options-actions";

export type SiteFeatureOptionData = ManagedListItemData;

export function SiteFeatureOptionsSection({
  items,
  companyId,
}: {
  items: SiteFeatureOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Site Özellikleri"
      description="Proje Kartındaki 'Site özellikleri' seçimi için ortak liste (Kapalı otopark, Yüzme havuzu, ...). Rusça adı sözleşmedeki {ozellik_adi_ru} etiketini doldurur. Özellikler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni site özelliği"
      itemNoun="Site özelliği"
      items={items}
      companyId={companyId}
      createAction={createSiteFeatureOptionAction}
      toggleAction={toggleSiteFeatureOptionAction}
      reorderAction={reorderSiteFeatureOptionAction}
      secondaryField={{
        label: "Rusça Adı",
        addPlaceholder: "Rusça adı (opsiyonel)",
        updateAction: updateSiteFeatureOptionNameRuAction,
      }}
    />
  );
}
