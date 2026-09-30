"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createApartmentFeatureOptionAction,
  toggleApartmentFeatureOptionAction,
  reorderApartmentFeatureOptionAction,
  updateApartmentFeatureOptionNameRuAction,
  updateApartmentFeatureOptionNameEnAction,
} from "./apartment-feature-options-actions";

export type ApartmentFeatureOptionData = ManagedListItemData;

export function ApartmentFeatureOptionsSection({
  items,
  companyId,
}: {
  items: ApartmentFeatureOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Daire Özellikleri"
      description="Yeni satış formundaki 'Daire Özellikleri' seçimi için ortak liste (Buzdolabı, Çamaşır makinesi, ...). Özellikler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni daire özelliği"
      itemNoun="Daire özelliği"
      items={items}
      companyId={companyId}
      createAction={createApartmentFeatureOptionAction}
      toggleAction={toggleApartmentFeatureOptionAction}
      reorderAction={reorderApartmentFeatureOptionAction}
      secondaryFields={[
        {
          field: "nameRu",
          label: "Rusça Adı",
          addPlaceholder: "Rusça adı (opsiyonel)",
          updateAction: updateApartmentFeatureOptionNameRuAction,
        },
        {
          field: "nameEn",
          label: "İngilizce Adı",
          addPlaceholder: "İngilizce adı (opsiyonel)",
          updateAction: updateApartmentFeatureOptionNameEnAction,
        },
      ]}
    />
  );
}
