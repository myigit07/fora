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
  secret,
}: {
  items: FacadeOptionData[];
  secret: string;
}) {
  return (
    <ManagedListSection
      title="Cepheler"
      description="Daire Kartı için ortak cephe listesi (Kuzey, Güney, Doğu, ...). Cepheler silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni cephe"
      itemNoun="Cephe"
      items={items}
      secret={secret}
      createAction={createFacadeOptionAction}
      toggleAction={toggleFacadeOptionAction}
      reorderAction={reorderFacadeOptionAction}
    />
  );
}
