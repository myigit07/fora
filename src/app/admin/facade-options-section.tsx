"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createFacadeOptionAction,
  toggleFacadeOptionAction,
  reorderFacadeOptionAction,
} from "./facade-options-actions";

export type FacadeOptionData = ManagedListItemData;

export function FacadeOptionsSection({
  items,
  companyId,
}: {
  items: FacadeOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Cepheler"
      description="Daire Kartı için ortak cephe listesi (Kuzey, Güney, Doğu, ...). Cepheler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni cephe"
      itemNoun="Cephe"
      items={items}
      companyId={companyId}
      createAction={createFacadeOptionAction}
      toggleAction={toggleFacadeOptionAction}
      reorderAction={reorderFacadeOptionAction}
    />
  );
}
