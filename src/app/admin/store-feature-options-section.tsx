"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createStoreFeatureOptionAction,
  toggleStoreFeatureOptionAction,
  reorderStoreFeatureOptionAction,
  updateStoreFeatureOptionNameRuAction,
  updateStoreFeatureOptionNameEnAction,
} from "./store-feature-options-actions";

export type StoreFeatureOptionData = ManagedListItemData;

export function StoreFeatureOptionsSection({
  items,
  companyId,
}: {
  items: StoreFeatureOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Dükkan Özellikleri"
      description="Proje Kartındaki 'Dükkan özellikleri' seçimi için ortak liste (Çelik giriş kapısı, Duşakabin, ...). Rusça / İngilizce adı sözleşmedeki {ozellik_adi_ru} / {ozellik_adi_en} etiketlerini doldurur. Özellikler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni dükkan özelliği"
      itemNoun="Dükkan özelliği"
      items={items}
      companyId={companyId}
      createAction={createStoreFeatureOptionAction}
      toggleAction={toggleStoreFeatureOptionAction}
      reorderAction={reorderStoreFeatureOptionAction}
      secondaryFields={[
        {
          field: "nameRu",
          label: "Rusça Adı",
          addPlaceholder: "Rusça adı (opsiyonel)",
          updateAction: updateStoreFeatureOptionNameRuAction,
        },
        {
          field: "nameEn",
          label: "İngilizce Adı",
          addPlaceholder: "İngilizce adı (opsiyonel)",
          updateAction: updateStoreFeatureOptionNameEnAction,
        },
      ]}
    />
  );
}
