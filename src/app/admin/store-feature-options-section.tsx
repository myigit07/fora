"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createStoreFeatureOptionAction,
  toggleStoreFeatureOptionAction,
  reorderStoreFeatureOptionAction,
  updateStoreFeatureOptionNameRuAction,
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
      description="Proje Kartındaki 'Dükkan özellikleri' seçimi için ortak liste (Çelik giriş kapısı, Duşakabin, ...). Rusça adı sözleşmedeki {ozellik_adi_ru} etiketini doldurur. Özellikler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni dükkan özelliği"
      itemNoun="Dükkan özelliği"
      items={items}
      companyId={companyId}
      createAction={createStoreFeatureOptionAction}
      toggleAction={toggleStoreFeatureOptionAction}
      reorderAction={reorderStoreFeatureOptionAction}
      secondaryField={{
        label: "Rusça Adı",
        addPlaceholder: "Rusça adı (opsiyonel)",
        updateAction: updateStoreFeatureOptionNameRuAction,
      }}
    />
  );
}
