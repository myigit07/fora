"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createApartmentTypeOptionAction,
  toggleApartmentTypeOptionAction,
  reorderApartmentTypeOptionAction,
} from "./apartment-types-actions";

export type ApartmentTypeOptionData = ManagedListItemData;

export function ApartmentTypeOptionsSection({
  items,
  companyId,
}: {
  items: ApartmentTypeOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Daire Tipleri"
      description="Daire Kartı için ortak daire tipi listesi (1+1, 2+1, ...) ve projelerin daire tipi kırılımının kaynağı. Tipler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni daire tipi"
      itemNoun="Daire tipi"
      items={items}
      companyId={companyId}
      createAction={createApartmentTypeOptionAction}
      toggleAction={toggleApartmentTypeOptionAction}
      reorderAction={reorderApartmentTypeOptionAction}
    />
  );
}
