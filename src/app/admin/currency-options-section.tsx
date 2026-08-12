"use client";

import { ManagedListSection, type ManagedListItemData } from "./managed-list-section";
import {
  createCurrencyOptionAction,
  toggleCurrencyOptionAction,
  reorderCurrencyOptionAction,
} from "./currency-options-actions";

export type CurrencyOptionData = ManagedListItemData;

export function CurrencyOptionsSection({
  items,
  companyId,
}: {
  items: CurrencyOptionData[];
  companyId: string;
}) {
  return (
    <ManagedListSection
      title="Para Birimleri"
      description="Firma Kartı banka hesapları için ortak para birimi listesi (TRY, USD, EUR, ...). Para birimleri silinmez, yalnızca pasifleştirilir."
      addPlaceholder="Yeni para birimi"
      itemNoun="Para birimi"
      items={items}
      companyId={companyId}
      createAction={createCurrencyOptionAction}
      toggleAction={toggleCurrencyOptionAction}
      reorderAction={reorderCurrencyOptionAction}
    />
  );
}
