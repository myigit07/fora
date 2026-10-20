---
paths:
  - "src/app/?app?/satislar/**"
  - "src/app/?app?/sozlesmeler/**"
  - "src/lib/contract/**"
  - "src/lib/sale-filters.ts"
  - "src/lib/sale-filter-options.ts"
  - "src/lib/customer-sales-where.ts"
  - "src/lib/installment-status.ts"
  - "src/components/quick-sale-dialog.tsx"
  - "src/components/quick-collection-dialog.tsx"
  - "src/components/layout/header-search.tsx"
  - "src/app/?app?/search-actions.ts"
  - "src/app/api/sozlesmeler/**"
  - "src/lib/pdf/sozlesme-fisi-document.tsx"
  - "src/app/musteri-fisi/**"
---

# Satış / Sözleşme area

Update this file IN PLACE when behavior changes — no phase/date/"fixed bug" history (git log has it).

## Domain model (v2)
- **Contract** is the layer above Sale: 1 Contract → 1..N Sales (one per daire, each with its own
  price/commission). Every sale is contract-wrapped (`createContract`, the Excel importer too).
  `contractId` is still nullable in the schema; a null-contract sale renders as its own single-row
  group and links fall back to `/satislar` (none remain after the reseed).
- **Buyers** = `ContractCustomer`, ONE ordered list applied uniformly to every Sale. No per-daire buyer
  subsets, no user-facing "primary"; sortOrder 0 feeds the singular contract-detail tags.
  `ownershipPercent` (mülkiyet payı) is display-only info (not used in any financial calculation),
  but it is entered with a default equal split (`equalOwnershipSplit`: 50/50, 33,33/33,33/33,34 —
  remainder to the last buyer) and for 2+ buyers every share is required (> 0, ≤ 100, max 2
  decimals) and the total must be exactly 100 (`ownershipSharesError`, compared in hundredths;
  `src/lib/contract/ownership-split.ts`, `npm run test:ownership`). Enforced on screen (wizard,
  Hızlı Yeni Satış, Sözleşmeyi Düzenle) AND server-side (`createContract`, `setContractBuyers`).
  Single buyer = 100. Adding/removing a buyer re-splits equally unless a share was hand-edited;
  "Eşit böl" resets. Old rows with null shares still DISPLAY as an even split and are pre-filled
  equally in Sözleşmeyi Düzenle. Do not remove the input without asking the product owner.
  Read buyers via `customerIsBuyer` (`customer-sales-where.ts`, the Sale-where fragment
  `{ contract: { customers: { some: { customerId } } } }`) and `saleBuyerNames` /
  `saleBuyerDisplayName` / `SALE_BUYERS_SELECT` (`contract/buyer-names.ts`). Write via
  `replaceContractBuyers` / `reconcileContractPrimaryBuyer` (`contract/sync-customers.ts` — plain
  helpers, a `tx`-taking fn can't be a Server Action).
  Removed and must not come back: `SaleCustomer`, `Sale.customerId`, `syncSaleCustomerIds`.
- **Payment mode** (`Contract.paymentEntryMode`, only shown for 2+ daires):
  - DAIRE_BAZLI = per-Sale `Installment`/`Collection` rows.
  - **ORTAK** = one shared plan on the Contract (`contractId` set, `saleId` null, never split).
  - ORTAK requires all daires in one Project (live-checked in the wizard + server-side) and is
    permanently locked once any installment exists.
  - `ContractPaymentEntry` and `contractEntryId` were removed.
- **Satış Temsilcileri** are contract-level, multi-person, any active company user (no role
  restriction; users are created only in `/admin` — no in-app quick-add):
  - `ContractInitialSalesRep` ("İlk Satış Temsilcisi", small "(Sözleşmeyi yapan temsilci)") is
    written once and never changed.
  - `ContractCurrentSalesRep` ("Güncel Satış Temsilcisi") starts as a copy of İlk
    (`createContractSalesReps`, `contract/sales-reps.ts`). It is the person dimension of every
    report/list.
  - `addCurrentSalesRep` / `removeCurrentSalesRep` (`sozlesmeler/[id]/actions.ts`,
    `contract.salesRep.edit` = FINANS only,
    row-locked tx) accept only active users, keep at least one, and are closed on a cancelled
    contract. A deactivated assigned user is shown as "(pasif)".
  - `ContractSalesRepHistory` is append-only ("Tarihçe" dialog). Creation writes ADDED rows.
  - `Sale` has NO rep columns.
- **Contract number:** `{year}-{seq}`, gap-free per company/year via `ContractCounter` +
  `reserveContractNumber` (`contract/contract-number.ts`) inside the create transaction.

## Sözleşme İptali (the ONLY cancel path)
- `cancelContract(contractId)` (`contract-actions.ts`) runs in one transaction. It İPTAL's every
  AKTIF Sale, frees each apartment (→ MUSAIT) and stamps `cancelledAt`/`cancelledById`. Ledgers
  (installments/collections/commission) are preserved. The action is IRREVERSIBLE and writes ONE
  `CONTRACT_CANCELLED` audit entry.
- Per-apartment cancel (`cancelSale`, SaleCard "İptal Et") was removed. To drop one daire, cancel the
  contract and create a new one.
- `cancelledAt != null` is the sole lock. EVERY mutation guards server-side via
  `isContractCancelled` / `CONTRACT_CANCELLED_ERROR` (`contract/cancellation.ts`). This covers
  collections (sale + contract level), commission, ek iş, masraf, Daire Özellikleri, `updateSale`,
  buyers, daire add/remove, Sözleşme Oluştur, rate/currency change and signed-contract upload.
- UI on a cancelled contract:
  - Sözleşme Kartı: "İptal Edilmiş" banner + red badge, every write button hidden (Müşteri Fişi İndir
    stays).
  - List: grey row + "İptal" tag.
  - Search: "İptal" tag, no Tahsilat button.

## Routes
- `/satislar` = **"Satış Sözleşmeleri"** list.
- `/sozlesmeler/[id]` = **Sözleşme Kartı**, the primary detail surface. Bare `/sozlesmeler` redirects
  to `/satislar`.
- `/satislar/[id]` has **no page** (404). The `satislar/[id]/` folder holds shared modules:
  `SaleCard` (`sale-card.tsx`), the collection/commission/extra-works dialogs, `actions.ts`,
  `schema.ts`, `collection-form-fields.tsx`, `payment-form-fields.tsx`,
  `generate-contract-button.tsx`.
- `satislar/[id]/duzenle` (single-Sale edit: price/discounts/installments/apartment/features) is KEPT.
  It uses `sale-form.tsx` + `updateSale` (`satislar/actions.ts`; there is no `createSale`).
  `updateSale` keeps the buyer list consistent via `reconcileContractPrimaryBuyer`. On an ORTAK contract
  it rejects per-sale installments and moving the daire to another project (price/commission and the
  other per-daire fields stay editable — ORTAK per-daire figures are derived on read). Entry point is the
  SaleCard "Düzenle" button; save/cancel return to `/sozlesmeler/[contractId]`.
- All links to a sale (Daire Kartı "Sözleşme Kartına Git", list, header search, Müşteri/Acente cards,
  dashboard, agent report) go to `/sozlesmeler/[contractId]`.

## Satış Sözleşmeleri list (`/satislar`)
- **Layout**
  - Grouped by Contract ("Revize" rowSpan design): each daire is its own always-visible row, joined by
    one vertically-centred rowSpan **Sözleşme** cell (left blue accent + `bg-muted/40`). The cell
    stacks: file-text → contract no; user → Güncel Satış Temsilcisi (comma-joined); calendar →
    `Contract.contractDate`; banknote → bold contract total (Σ visible sale prices).
  - A single-sale group shows "—" for a missing number.
  - Group boundary: `border-b-[3px]`.
  - Grouping happens in `page.tsx` post-filter (`SaleGroup`). Pagination is per group (`PAGE_SIZE`).
  - Row click → Sözleşme Kartı. Müşteri / Daire No cells are their own links (`stopPropagation`) to
    `/tanimlar/musteriler/[id]` / `/tanimlar/daireler/[id]`: each buyer is a separate link joined by
    plain " ve "/", ".
- **Columns (12):** Sözleşme | Müşteri | Proje | Daire No | Tip | Kat | m² | Acente | Satış Fiyatı |
  Tahsilat % | Kalan Bakiye | Durum.
  - Daire No / Tip / Kat / m² are per-apartment, never contract-level summaries.
  - There is no standalone Sözleşme Tarihi column.
- **Filters (AND):** live-text Sözleşme No (`contract.contractNumber contains`; null-contract never
  matches), Müşteri Adı, Daire No; Güncel Satış Temsilcisi dropdown (active users + deactivated users
  still assigned, "(pasif)"); Proje / Daire Tipi / Acente / Tahsilat % selects; Min/Max Sözleşme Tutarı
  (post-fetch on the contract total, drops a contract's sales together); Sözleşme Tarihi range.
- **Date filter** (`buildSalesWhere`): OR of `Contract.contractDate` (contracted) and the sale's own
  `contractDate` (null-contract). It is inclusive same-day: the client sends
  `toRangeStartParam` / `toRangeEndParam` and the server parses them with
  `parseRangeStart` / `parseRangeEnd` (`src/lib/date-range.ts`). Never `toISOString().slice(0,10)`.
- **Data path:** `list-actions.ts` → `list-data.ts` → `fetchFilteredSales` (`src/lib/sale-filters.ts`;
  the same function feeds the Excel export). It selects `contractId`, `apartment.areaM2`, agent name.
  ORTAK daire tahsilat % uses `ortakShares`.

## Sözleşme Kartı (`/sozlesmeler/[id]/page.tsx`)
- **Header:** No / tarih / daire·alıcı sayısı / Σ tutar / ödeme modu.
- **Actions:**
  - Every button is gated by its own key (`can()` in `page.tsx`, all closed on a cancelled
    contract except notes and downloads):
  - **Sözleşme Oluştur** (`GenerateContractButton`, `contract.word.generate`: FINANS, SATIS): single
    daire → `generateContract`; multi → `generateBundledContract` + contractId. The "Firma Kartı"
    link in its no-template warning is plain text without `company.view`.
  - **Müşteri Fişi İndir** (`/api/sozlesmeler/[id]/musteri-fisi`, all roles).
  - **Sözleşmeyi Düzenle** (`ContractEditDialog`, shown with `contract.buyersFeatures.edit`).
  - **Tahsilat Ekle** (`contract-collection-button.tsx`, `payment.write`: FINANS): ORTAK →
    `createContractCollection`; DAIRE_BAZLI → `createCollection` (single daire direct, multi via a
    daire picker).
  - **Sözleşmeyi İptal Et**, **Kuru düzenle**, **Para birimini değiştir** (`contract.manage`:
    FINANS; see `money-currency.md`).
  - **Güncel Satış Temsilcisi** ekle/çıkar (`contract.salesRep.edit`: FINANS).
- **Body:**
  - Buyer union.
  - Every daire is a full-width accordion card (`apartment-accordion.tsx`, grid-rows animation)
    embedding the `SaleCard` on expand (single daire: open by default).
  - **Fiyat Özeti / Genel Toplam** box (D2): vertical waterfall + collection ring + green panel,
    totals via `aggregatePricing`.
  - **Payment tables ON THE PAGE, never inside the accordion** — ONE shared set in
    `sozlesmeler/[id]/payment-tables/` (same columns/alignment/empty state/footer everywhere,
    money columns right-aligned):
    - `InstallmentPlanTable`: No / Vade Tarihi / Tutar / Kalan / Durum (FIFO via
      `computeInstallmentAllocations`); no actions.
    - `CollectionsTable`: Tarih / Tutar (+ Manuel karşılık / Kur note) / Sözleşme Karşılığı
      (conditional) / EUR Karşılığı (conditional, + "Kur farkı") / Ödeme Yöntemi / Not / edit-delete;
      header "Tahsilat Ekle"; footer Toplam Tahsilat · Kalan Borç · Vadesi Geçmiş Tutar (+ Fazla Ödeme).
    - `CommissionPaymentsTable` (ACENTE_ILE daire only): Tarih / Tutar ("8.642 USD (€ 7.650)" +
      Manuel note + `FxDiffMark`) / Sözleşme Karşılığı (conditional) / Ödeme Yöntemi / Not /
      edit-delete; header "Komisyon Ödemesi Ekle"; footer Toplam Komisyon · Ödenen · Kalan.
    - Rows come from the server; dialogs `router.refresh()` → header, D2, tables, footers refresh together.
    - Layout: single daire → the three tables directly; multi DAIRE_BAZLI → per-daire heading
      ("Proje · Daire X") with its three tables; ORTAK → Ortak Taksit Planı + Ortak Tahsilatlar,
      the display-only "Daire Bazlı Tahsilat (Tahmini)" card, then per-daire Komisyon tables.
    - Write buttons: `canPay` (`payment.write` && not cancelled) && daire AKTIF; ORTAK table: `canPay`.
  - **Sözleşme Notu** (`contract-notes.tsx`, `ContractNote`, append-only, `addContractNote`):
    `note.add` for all three roles, also on a cancelled contract; current note + "Sözleşme Not
    Tarihçesi"; no edit/delete. Audit UPDATE / CONTRACT / `field: "note"`.
  - **Sözleşme Geçmişi**: `GeneratedContract` by `contractId`, "Toplu Sözleşme" badge for bundled rows.
  - **İmzalı Sözleşme** upload (bottom; `contract.signed.upload`: FINANS, SATIS — not YONETICI;
    downloads for all roles).
- **ORTAK:** no per-daire Taksit/Tahsilat anywhere (the daire Fiyat Özeti hides its progress bar).
  Mirror rule: `createContractCollection` rejects a non-ORTAK contract (a DAIRE_BAZLI contract never
  gets a contract-level collection), just as `createCollection` rejects an ORTAK daire.
  Ortak tahsilat edit/delete = `updateContractCollection` / `deleteContractCollection`: same guards
  as daire collections (`payment.write`, company check, row must have `contractId` = this contract
  AND `saleId` null, cancelled-contract lock, currency check, audit UPDATE / DELETE, HARD delete).
  They write ONLY that single contract-level row — no `distributeByPriceRatio`, no per-Sale writes;
  daire shares stay display-only and recompute on read.
- **Komisyon payments** (page Komisyon table): each row shows the amount actually paid
  ("8.642 USD (€ 7.650)" via `MoneyWithEur`) + `FxDiffMark`; a non-EUR contract adds a "Sözleşme
  Karşılığı" column only for rows paid in another currency. Edit/delete (`updateCommissionPayment` /
  `deleteCommissionPayment`, `commission-payment-dialog.tsx` edit mode +
  `delete-commission-payment-dialog.tsx`) mirror collection edit/delete exactly: `payment.write`,
  company check + payment.saleId match, cancelled-contract lock, HARD delete, audit UPDATE / DELETE
  (create = COMMISSION_PAID), no salesChannel check; agentId and the sale's Komisyon /
  commissionSource are never touched. UI gate = `canPay && sale.status === "AKTIF"`. CREATE (both
  `createCommissionPayment` from the Sözleşme Kartı and `createAgentCommissionPayment` from the Acente
  Kartı) goes through `writeCommissionPayment`, which requires the sale to be AKTIF and `ACENTE_ILE`.
- **SaleCard** = per-apartment body only (the accordion content):
  - Temel Bilgiler, `SaleFinancials` (= daire Fiyat Özeti, multi-daire only), ek işler, Daire Özellikleri editor
    (`sale-apartment-features.tsx`, from the `ApartmentFeatureOption` catalog), Masraf Kalemleri
    (`sale-expense-items.tsx`), read-only Site Özellikleri / Proje Teslim Tarihi (from
    `Project.siteFeatures` / `plannedCompletionDate`), Satış Kanalı, Acente Temsilcisi, Teslim
    Gecikmesi Ceza Tutarı.
  - Flags (each `can()` && sale AKTIF): Düzenle → `/satislar/[id]/duzenle` (`sale.edit`: FINANS),
    Ek İşler Tahsilatı (`payment.write`), Daire Özellikleri kaydet (`contract.buyersFeatures.edit`:
    FINANS, SATIS — writes only `Sale.apartmentFeatures`, never Apartment fields), Masraf Kalemleri
    (`expense.write`: FINANS). "Müşteri Kartına Git" for every role.
  - **Satış Notu** = `Sale.notes`, read-only here (entered in the wizard's Notlar step, changed only
    via the Düzenle form / `sale.edit`). Contract notes are the separate Sözleşme Notu.
  - Contract-level concerns are NOT in SaleCard.
- **Sale access:** view `contract.view` (all roles); the edit page + `updateSale` are `sale.edit`.

## Contract editing (`contract-edit-dialog.tsx`)
- **One action, two sections:** `getContractEditData` requires `contract.buyersFeatures.edit`
  (FINANS, SATIS) and always returns buyers + customer options; the apartment section (sales,
  project/apartment/feature catalogs, mode lock) is queried ONLY when
  `can(role, "contract.manage")` (FINANS), else `apartments: null`. The dialog renders what the
  server returned — SATIS sees only "Alıcılar & Mülkiyet Payları". One request on purpose (Next
  queues a client's actions, two calls added a round trip).
- `setContractBuyers` (`contract.buyersFeatures.edit`): add/remove/reorder/ownership% (2+ buyers →
  total exactly 100), applied to every Sale. `reconcileContractPrimaryBuyer` (single-sale edit)
  gives a swapped-in primary buyer the replaced buyer's share, so the total stays 100.
- `addApartmentToContract` (`contract.manage`): inherits buyers, own MANUAL commission.
  DAIRE_BAZLI → own installments; ORTAK → same project only, joins the shared plan.
- `removeApartmentFromContract` (`contract.manage`): the Sale is never deleted; it moves to a new
  single-line Contract with a copy of buyers, sales reps (`copyContractSalesReps`) and currency +
  locked rate (`copyContractRateFields`). BLOCKED for ORTAK — cancel and recreate instead.
- `masraf` stays out of the wizard (SaleCard only).

## Creation wizard (`ContractForm`)
- **Where:** `/satislar/yeni` and the Hızlı Yeni Satış dialog. Files: `contract-form.tsx`,
  `contract-schema.ts`, `createContract` in `contract-actions.ts`.
- **Access:** `sale.create` (FINANS, SATIS) for the page, `getQuickSaleFormData` and
  `createContract` — every field can be entered at creation (price, Komisyon, taksit, ek iş, ceza).
  Kur önizleme `previewContractRate` = `["sale.create", "contract.manage"]` (also used by Kuru
  düzenle / Para birimini değiştir). Quick "Yeni Müşteri" = `customer.write`; quick "Yeni Acente"
  only with `definitions.write` (`canCreateAgent`, hidden for SATIS).
- **Steps (4):** Sözleşme Bilgileri / Daireler / Ödeme & Taksit / Notlar.
- **Contract-level fields (entered once):** buyers (`buyers-field.tsx`; the buyer dropdown opens
  upward via `Combobox side`), Satış Kanalı, Acente, İlk Satış
  Temsilcisi (multi-select, the company's active users — no quick-add), Firma
  Yetkilisi, tarih, Sözleşme Para Birimi + Sözleşme Kuru.
- **Per daire:** `DaireCard` (`daire-card.tsx`) — apartment, pricing, Daire Özellikleri (required
  multi-select, "Yok"-first mutually exclusive; stored as an array of option names,
  `satislar/apartment-features.ts`; `parseApartmentFeatures` accepts any name so admin-added/custom
  names survive). Header strip is numbered with a blue left accent. "+ Başka Daire
  Ekle" reveals multi-daire.
- **Negotiated commission** (ACENTE_ILE & 2+ daires, optional): one total
  (`Contract.negotiatedCommissionTotal`) split by price ratio into each Sale's `commissionAmount` →
  `commissionSource = CONTRACT_DISTRIBUTED`. This is the ONLY use of `distributeByPriceRatio`.
  Editing that sale's commission flips it back to MANUAL.
- **Planner:** all figures go through `planContract` (`contract/plan.ts`, pure, cent-exact, also
  drives the live display). Buyers are not part of the plan.
- **Layout:**
  - `/satislar/yeni` passes `showSummary` → right sticky `ContractSummaryPanel`
    (`contract-summary-panel.tsx`, display-only, never writes or validates; EUR equivalent only in
    MANUEL rate mode). The quick dialog has no panel.
  - Sticky needs the page-scoped rule `main:has([data-contract-wizard-page]){overflow-y:visible;
    overflow-x:clip}`, because the global `<main>` has `overflow-y-auto`. Removing that global
    overflow is a separate, deferred decision.
- **Pricing groups** (`sale-pricing-fields.tsx`, `PricingGroup`), in fixed order: Liste Fiyatı
  (Brüt+Net) → Satış ve Komisyon → İndirimler (otomatik) → Baz Fiyat (otomatik, always below the
  discounts) → "Ek İşler, Ceza ve Masraflar".
  - Computed groups: dashed border + "Otomatik" badge.
  - Manual inputs: `--card` (dark `--background`). Use selector `input`/`[role=combobox]`, because
    `FormControl` rewrites `data-slot`.
  - The same look applies everywhere: wizard, quick dialog, Daire Ekle, edit form.
- **Step strip:** a SEPARATE card above the form (and above the summary panel), boxed-number style.
  It is shared by all 4 steps and the quick dialog. Completed steps are clickable; future steps are
  disabled.
- **Step 1 layout:** side-label layout (`step-section.tsx`): title + description LEFT, fields RIGHT in
  a 6-col grid.
  - Satış Kanalı / Sözleşme / Alıcılar are separated by a thin `Separator`.
  - Firma Yetkilisi + İlk Satış Temsilcisi are full rows.
  - Manual controls are white (same rule as `PricingGroup`).
  - Steps 2–4 use `PricingGroup` boxes / daire cards instead.
- **Reserved daireler:** REZERVE daireler are selectable ("· Rezerve" tag, non-blocking warning). The
  server rejects only SATILDI.
- **One AKTIF sale per daire:** every path that creates a Sale or moves it to another apartment
  (`createContract`, `addApartmentToContract`, Excel import, `updateSale`) calls
  `lockApartmentsForActiveSale` (`src/lib/contract/apartment-availability.ts`) inside its transaction
  (row lock + AKTIF-sale check) and maps conflicts via `activeSaleConflictMessage`; the partial unique
  index is the DB backstop (P2002 → "Bu daire için zaten aktif bir satış var."). New write paths must
  do the same.

## Pricing (single source `src/lib/contract/pricing.ts`, `npm run test:pricing`)
- **Stored inputs:**
  - Liste Fiyatı (Brüt): from the Daire Kartı. A hand edit sets `listPriceGrossManual` and shows the
    yellow warning; "Daire Kartı fiyatına dön" resets it.
  - Liste Fiyatı (Net): auto `Brüt × LISTE_NET_ORANI (0,85)`, re-derived on every Brüt change until
    hand-edited (`listPriceNetManual`; "Otomatiğe dön"). The server recomputes Net whenever the flag
    is false (`resolveListPriceNet`).
  - Satış Fiyatı: manual, > 0.
  - Komisyon Tutarı: manual, ≥ 0; > 0 only for ACENTE_ILE. Direct channels are locked to 0 in UI, zod
    and `planContract`.
- **Derived, never columns:**
  - Baz = Satış − Komisyon.
  - Brüt İndirim = Brüt − Satış (/Brüt).
  - Net İndirim = Net − Baz (/Net).
  - Both discounts are "list − realized"; negatives are normal (no clamp/warning).
  - Komisyon oranı = Komisyon/Satış (informational).
- **Multi-sale totals:** `aggregatePricing` computes ratios from TOTALS — never average per-sale
  ratios.
- `toPricingSource` counts commission only under ACENTE_ILE (no leak through Baz/Net İndirim).
- **Rounding:** amounts round to cents, ratios are not rounded, denominator 0 → 0.
- **Functions:** `calcListPriceNet`, `calcBasePrice`, `calcGrossDiscount`, `calcNetDiscount`,
  `calcCommissionRate`, `derivePricing`, `aggregatePricing`, `resolveListPriceNet`, `nextListPrices`
  (form: Net follows Brüt unless manual), `toPricingSource`, `roundEur`.
- **Used by:** wizard (`SalePricingFields`), SaleCard Fiyat Özeti, Sözleşme Kartı Genel Toplam, Daire
  Kartı, dashboard, Satış Ekibi report, Excel export, Acente Fişi, import.
- **Removed concepts** (do not reintroduce): `companyDiscountEur`, `agentCommissionDiscountEur`,
  `commissionRate`, `basePriceEur`, "Komisyon İndirimi", the `list × 15%` formula.
- No `.docx` tag exists for any of these except `{satis_fiyati}`/`{fiyat}`/`{toplam_satis_fiyati}`.

## Sales channel & commission
- `salesChannel` is required going forward (legacy nulls untouched).
  - ACENTE_ILE → Acente (required) + Acente Temsilcisi (free text) shown, commission manual.
  - Direct channels → those fields hidden + cleared (also nulled server-side), commission 0.
- `planContract` keys off `salesChannel === "ACENTE_ILE"`, not agent presence.

## Collections / FIFO (`src/lib/installment-status.ts` — single source)
- `computeInstallmentAllocations(installments, totalCollected)` waterfalls total collected over
  installments by (dueDate, installmentNo). It returns per-installment `{status, paidAmount,
  remaining}` + `totalOverpayment` (no plan → all collected = overpayment).
- Compute-on-read; collections are not linked to installments.
- Statuses: ODENDI / KISMI_ODENDI / KISMI_ODENDI_GECIKMIS / GECIKMIS / BEKLIYOR
  (`INSTALLMENT_STATUS_LABELS`). `isOverdueStatus` = GECIKMIS ∪ KISMI_ODENDI_GECIKMIS.
  `INSTALLMENT_EPSILON` = 0,01. `computeInstallmentStatuses` = backward-compatible status-only
  wrapper.
- Overdue amount = the REMAINING balance of overdue installments.
- Every read site (cards, reports, dashboard, WhatsApp, PDFs) uses this.
- **ORTAK rule:** `createCollection` rejects a per-Sale collection on an ORTAK-contract sale.
  - Quick-collection picker (`quick-collection-actions.ts`) excludes ORTAK.
  - Header search routes ORTAK to `createContractCollection` (`CollectionDialog` contractId mode).
  - Hızlı Tahsilat Girişi (sidebar) and the header-search "Tahsilat" button are
    `payment.quickCollection` (FINANS only); the search itself is `search.use` (all roles).

## Header search (`header-search.tsx` → `search-actions.ts`)
- Matches any contract buyer's name, apartment no, or contract number (full `2026-0088` or partial
  `0088`). Every row shows the Sözleşme No.
- An ORTAK contract collapses to ONE row (dedup by contractId, lists all unit nos).
- "Detaylar" → `/sozlesmeler/[contractId]` for every row (null-contract → `/satislar`).
- "Tahsilat": ORTAK → contract-level `createContractCollection`; DAIRE_BAZLI → per-Sale
  `createCollection` (`QuickCollectionDialog`).

## Müşteri Fişi PDF
- The ONLY Müşteri Fişi is the contract-level `src/lib/pdf/sozlesme-fisi-document.tsx` via
  `api/sozlesmeler/[id]/musteri-fisi`.
- **Contents:** all buyers (names only — never the ownership %), one row per daire with price breakdown, collections, ek işler, taksit plan
  (ORTAK → shared plan), Σ totals. Shows ONLY Satış Fiyatı — never list prices, Baz, discounts or
  commission.
- **Layout:** the whole document is drawn at 80% (`SCALE` / `scaleStyles` / `z()` in the file; other
  PDFs unscaled). ORTAK headings are "Ödeme Planı" / "Tahsilatlar" (no "Ortak" wording in the PDF).
  Multi-daire "Daire Detayları": cards two per row (odd last half width); a card taller than a page
  (`fitsOnPage` estimate) goes full width alone and splits across pages — react-pdf silently CUTS a
  `wrap={false}` block taller than a page, so never force one.
- **Collection rate line:** EUR contract → "1 EUR = X {cur}" under foreign payments (and the Manuel
  Karşılık note); non-EUR contract → only "orijinal = sözleşme tutarı" + "(€ …)", NO Merkez Bankası
  rate line (Manuel Karşılık note kept).
- The per-sale `musteri-fisi-document.tsx` + `api/satislar/[id]/musteri-fisi` were removed.

## Excel import (`satislar/ice-aktar`, template `api/satislar/sablon`)
- **Access:** `sale.import` (FINANS only) for the page, `importSales` and the template route. The
  list's Excel export (`api/satislar/disa-aktar`) is `sale.exportExcel` (all roles).
- Contract-wraps each row (single-line Contract + number + one `ContractCustomer`).
- **Helpers:** `src/lib/excel/` (`sale-import-columns`, `export-workbook`, `sanitize-cell`).
- **Columns:** Liste Fiyatı (Brüt) (legacy "Liste Fiyatı (EUR)" accepted), optional Liste Fiyatı (Net)
  (blank → ×0,85, filled → manual), Satış Fiyatı, optional Komisyon Tutarı (only with an Acente),
  "Acente Adı" (legacy "Emlakçı Adı" accepted).
- `.xlsx` is read via `readXlsxSheetsSafely` (`src/lib/excel/safe-xlsx.ts`, see CLAUDE.md "Untrusted
  bytes"): Satışlar ≤ `MAX_IMPORT_ROWS` (1000), Taksitler ≤ `MAX_IMPORT_INSTALLMENT_ROWS` (20 000);
  cells are sanitized on export (`excel/sanitize-cell.ts`).
- ⚠️ Known gap: the importer doesn't set `salesChannel`, so imported commission stays hidden by the
  ACENTE_ILE gate.

## Contract `.docx` generation
- **Engine:** `src/lib/contract/fill.ts` (pure, no "use server"). Tag vocabulary + engine notes:
  `docs/sozlesme-sablonu-etiketleri.md`. `docxtemplater-image-module-free` pulls the abandoned
  `xmldom` 0.1; `package.json` `overrides` swaps it for `@xmldom/xmldom` 0.8 LTS (same API; the
  module only parses XML on its PowerPoint path). Don't drop the override.
- **Generate actions:**
  - `generateContract(saleId, language)` / `generateBundledContract(…, contractId, language)`.
    A client-sent `contractId` must be the caller company's, not cancelled, and every selected sale
    must belong to it; a sale of any cancelled contract blocks generation (also without `contractId`).
  - Language is required on every generation (`components/contract-language-picker.tsx`,
    `parseContractLanguage` in `contract/language.ts`). It is not stored on the Contract.
  - Each run uploads the filled `.docx` to R2 and appends a `GeneratedContract` row (history kept) +
    audit `CONTRACT_GENERATED`.
- **Warnings:** pre-generation warnings (missing fields, prior generation, no active template) are
  non-blocking. An empty buyer list returns an error (no fallback).
