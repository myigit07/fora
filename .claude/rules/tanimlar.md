---
paths:
  - "src/app/?app?/tanimlar/**"
  - "src/app/?app?/log-kayitlari/**"
  - "src/app/api/tanimlar/**"
  - "src/app/api/log-kayitlari/**"
  - "src/lib/pdf/acente-fisi-document.tsx"
  - "src/lib/pdf/daireler-document.tsx"
  - "src/lib/pdf/emlakcilar-document.tsx"
  - "src/components/bank-account-dialog.tsx"
  - "src/lib/bank-account-schema.ts"
  - "src/lib/with-current.ts"
---

# Tanımlar (cards) & Log Kayıtları

Update IN PLACE; no history.

## Common
- **Access** (keys in `src/lib/permissions.ts`, see Roles in CLAUDE.md): pages `requirePermissionPage`
  (`definitions.view` / `customer.view` / `company.view`), pages pass `canX` flags computed with
  `can()`.
  - Müşteri: view all roles; create/edit/photo/passport `customer.write` (FINANS, SATIS).
  - Proje / Daire / Acente: view all roles; create/edit/plan/bank/office/imza sirküleri
    `definitions.write`, delete `definitions.delete`, Daire Excel import + toplu ekle + şablon
    `definitions.import` — FINANS only. Daireler/Acenteler Excel + PDF `definitions.exportList`
    (all roles; columns = what the list shows).
  - Firma Bilgileri: view `company.view` (YONETICI, FINANS — SATIS has no access); edit `company.edit`
    (FINANS). Word / Müşteri Fişi / Acente Fişi / list PDFs read company data on the server, so they
    work for SATIS too.
- **Append-only notes** (CustomerNote/ApartmentNote/AgentNote; ContractNote on the Sözleşme Kartı):
  `note.add` for all three roles — YONETICI's only write. An edit inserts a NEW row; the current
  note = newest row. Each card has a "… Not Tarihçesi" modal. No note edit/delete for any role.
  Audit: UPDATE / entity / `metadata.field = "note"`.
- **Catalog dropdowns** use `withCurrent` (`src/lib/with-current.ts`) so a deactivated stored value
  never disappears from a controlled `<Select>`.
- **Telefon** (`src/lib/phone.ts` display/search/input helpers, `src/lib/phone-validation.ts` server
  write rules, `npm run test:phone`): optional everywhere. ONE shared input
  `src/components/phone-input.tsx` (country-code box, default "+90" + number box, digits only,
  auto-spaced; +90 → "XXX XXX XX XX" / 10 digits, other codes → ≤ 15 digits incl. the code, groups of
  3) in Müşteri Kartı, wizard/Hızlı Satış "Yeni Müşteri Ekle", Yeni Acente + list quick edit, Acente
  Kartı, wizard quick agent and every Firma İletişim No row. Müşteri, Acente and Firma → country code
  required, stored international ("+90 532 123 45 67"); the old "agent without code = TR" rule is
  gone. An unparseable legacy value is shown as-is and sent back untouched unless the user retypes it.
  Only a changed value is validated (an unchanged stored value passes as-is); no data migration —
  display/Word/PDF format via `formatPhoneForDisplay`, unparseable legacy text shown raw. Search is
  digit-based (`phoneMatchesQuery`, Combobox `digitKeywords`). WhatsApp authorization numbers
  (admin panel) are out of scope.
- **User management is NOT here:** no in-app user page or user-creating action (`kullanicilar/` was
  removed). Users are created/edited only in `/admin`.

## Müşteri Kartı (`musteriler`, `musteriler/[id]`)
- **Uploads (R2):** photo (`MAX_PHOTO_SIZE_BYTES` 3 MB, `IMAGE_ONLY_TYPES`) + passport PDF.
- **Detail:**
  - **Satış Bilgileri** table (Proje / Daire No → Daire Kartı / Satış Fiyatı / Durum) + a "… Kartına
    Git" button per distinct apartment.
  - **Toplu Sözleşme Oluştur** (`contract.word.generate`: FINANS, SATIS; 2+ sales): checkbox
    dialog (`bundled-contract-button.tsx`, AKTIF pre-checked, İPTAL unchecked) →
    `generateBundledContract` with the active TOPLU template, plus "Toplu Sözleşme Geçmişi".
- **List:** client-side AND filters (unpaginated): Ad/Telefon text, Proje, Satın Alma Durumu, Ana
  Uyruk, contractDate range. **Daire Bilgisi** column = one line per sale `Proje — Daire {unitNo}` →
  `/sozlesmeler/[contractId]` (null-contract → `/satislar`), "(İptal)" tag. A customer can own many
  apartments.
- Customer → sales resolution uses `customerIsBuyer`.

## Proje Kartı (`projeler`, `projeler/[id]`)
- **Fields:** location/land/block fields, manual completion %, Site özellikleri + Dükkan özellikleri
  checkboxes (from `SiteFeatureOption` / `StoreFeatureOption`).
- **Stored as names:** both checkbox sets are stored as NAME arrays on `Project.siteFeatures` /
  `storeFeatures`; `parseSiteFeatures` / `parseStoreFeatures` accept any name.
- **Computed, never stored:** Toplam daire adedi (`_count`) and Daire tipi kırılımı (`groupBy type`).

## Daire Kartı (`daireler`, `daireler/[id]`)
- **List:** filterable (no sorting), with quick inline add/edit + bulk add. Columns include
  Liste Fiyatı (Brüt) (= `Apartment.listPrice`, in `listPriceCurrency`, "—" when empty) and Liste
  Fiyatı (Net) (derived via `calcListPriceNet`, never stored); same columns in the Excel export (+ "Para
  Birimi") and the project PDF.
- **Yeni Daire Ekle / quick edit dialog** has an optional Liste Fiyatı (Brüt) field (empty = null);
  `createApartment` / `updateApartment` write it. Bulk add has no price field.
- **Detail:**
  - Ada/Parsel/Adres are read live from the Project.
  - Tip/Cephe come from catalogs.
  - Brüt/Net m², banyo/balkon, Liste Fiyatı (Brüt) (+ `listPriceCurrency`, manual, independent of
    any sale).
  - "Daire planı" R2 upload.
  - Daire notları.
- **Satış Bilgileri** section reads the ACTIVE sale (hidden when none). Link "Sözleşme Kartına Git".
- **Plan upload rule:** the plan is REQUIRED only on single-add create — uploaded before the row,
  with a best-effort R2 rollback on failure. Not on edit, bulk add or Excel import.
- **Status is DERIVED for display** (ONE helper `deriveDisplayStatus`, `src/lib/apartment-status.ts`,
  `npm run test:apartment-status`): an AKTIF sale → "Satıldı", else stored REZERVE → "Rezerve", else
  "Müsait". Used by the list, status filter, Excel export, Daire Kartı AND the Daireler PDF (the PDF
  route queries active-sale existence like `daireler/page.tsx`) — never print the raw stored status.
  - Edit dropdowns offer only Müsait/Rezerve, and are disabled while a sale is active.
  - Writes enforce (`createApartment` / `updateApartment` / `updateApartmentCard`): active sale →
    SATILDI; a stray SATILDI without a sale → MUSAIT.
  - Repair script: `scripts/fix-stale-apartment-status.ts` (dry-run default, `--apply` only with
    approval).
- **Excel import** (`daireler/ice-aktar` + `api/tanimlar/daireler/sablon`):
  - Mirrors the sales importer (`ImportClient` / `validateApartmentRows` / `importApartments`).
  - Name-matched Proje / Tip / Cephe (a value not in the catalog rejects the row).
  - Create-only (an existing unitNo rejects).
  - Plan not required; status Müsait/Rezerve only.
  - Price column "Liste Fiyatı (Brüt) (EUR)"; the old header "Liste Fiyatı (EUR)" is still accepted.

## Acente Kartı (`emlakcilar`, `emlakcilar/[id]`)
- **Terminology:** always **"Acente"** in UI (never "Emlakçı"); the `Agent` model,
  `emlakcilar` routes and `agent*` fields keep their names.
- **Field labels:**
  - Ünvan = `firmName`.
  - **Sahibi** = `Agent.name` (also `{acente_yetkili}` and the `{acente_adi}` fallback).
  - **Yetkili Personel** = `collectionAuthorizedPerson`, free text, an external person (not a User).
  - Plus Vergi No / Telefon / E-posta / Yasal Adres / Komisyon Oranı Notu.
- **Uploads / lists:** İmza Sirküleri (R2), Banka Hesapları (`AgentBankAccount`, shared
  `BankAccountDialog` / `bankAccountSchema`), Ofis Adresleri (`AgentOfficeAddress`, separate from the
  single `Agent.legalAddress`), Acente notları.
- **"Satışlar ve Komisyonlar"** table comes from `getAgentSalesWithCommission` (AKTIF + ACENTE_ILE;
  per-sale totals). The page is `force-dynamic` and every commission-payment write revalidates it.
- **"Komisyon Ödemeleri"** table (below it; `commission-payments-section.tsx`) lists EVERY payment
  to the agent (`loadAgentCommissionPayments`: payment.agentId + ACENTE_ILE sales), INCLUDING
  cancelled contracts ("İptal edilmiş sözleşme" tag, edit/delete hidden). No total row (the table
  above keeps its own scope). Amount = what was actually paid, "8.642 USD (€ 7.650)". Filters Tarih
  range / Proje / Daire (narrowed by Proje) / Müşteri search affect ONLY this table; they live in
  component state and are passed as query params to the Acente Fişi PDF. Filtering + the PDF filter
  note come from ONE pure module (`src/lib/commission-payment-list.ts`,
  `npm run test:commission-payments`).
- **"Komisyon Ödemesi Ekle"** (`payment.write`: FINANS only; edit/delete in the table likewise):
  two buttons — next to "Acente Fişi PDF İndir" and top right of "Komisyon Ödemeleri" — open
  `agent-commission-payment-dialog.tsx` (Hızlı Tahsilat style: Proje → Daire, then the shared payment form). Options =
  `loadAgentCommissionTargets` (this agent's AKTIF, ACENTE_ILE sales on non-cancelled contracts;
  ORTAK daireler listed one by one with an "Ortak · 2026-00xx" tag — the payment still attaches to
  the Sale). Server: `createAgentCommissionPayment` re-checks sale ∈ this company AND this agent,
  AKTIF, ACENTE_ILE, not cancelled, then the same write path as the Sözleşme Kartı
  (`writeCommissionPayment`: currency/Manuel Karşılık, audit COMMISSION_PAID, notification).
- **Acente Fişi PDF** (`agent.fisi`: all three roles): `api/tanimlar/emlakcilar/[agentId]/acente-fisi`,
  `acente-fisi-document.tsx` (landscape A4, navy/gold, owns the shared `LogoImage` type), ORTAK-aware.
  PDF title "ACENTE BİLGİLENDİRME FORMU" (button label / filename stay "Acente Fişi"); the logo sits on
  a small gold square (`logoWrap`) — unlike the Müşteri Fişi, which draws it with no background. It also prints the "Komisyon Ödemeleri"
  table with the on-screen filters applied + a small "Filtre — …" note (no note without filters).

## Firma Kartı (`firma-ayarlari`)
- **Model:** enriches the tenant's own `Company` row.
  - Unvan = `Company.name`.
  - Adres; İletişim No / E-mail are JSON string arrays.
  - **Firma Yetkilileri** (`CompanySalesContact`, users only) = the pool for the per-sale "Firma
    Yetkilisi" dropdown.
- **Banka Hesapları:**
  - Edited in its OWN `CompanyBankAccountDialog` + `companyBankAccountSchema` (6 fields, deliberately
    diverged from the shared agent dialog). IBAN/SWIFT are normalized.
  - `bankNameBranch` is deprecated: kept only for the legacy row, never written.
- **Logo:** stored as a base64 data URI on `Company.logoUrl` — deliberately not migrated to R2.
  Upload: header-checked (`LOGO_UPLOAD_LIMITS`) then re-encoded with sharp to ≤ 1000 px
  (`src/lib/logo-reencode.ts`); only the re-encoded bytes are stored.
- **Sözleşme Şablonları:** six slots (TEKLI/TOPLU × TR / TR_RU / TR_EN).
  - Each slot is a separate `.docx` (`DOCX_ONLY_TYPES` + `MAX_DOCX_SIZE_BYTES` + zip-bomb guard
    `docxZipError` + a `word/document.xml` pizzip check).
  - Uploading deactivates only the same slot's active row; old rows and R2 objects are retained.
- **Access:** `company.view` (YONETICI read-only, FINANS) / `company.edit` (FINANS); SATIS none.
- **Log link:** "Log Kayıtları" is linked at the bottom (not in the sidebar).

## Log Kayıtları (`log-kayitlari`)
- Company-scoped audit viewer (`auditLog.view`: YONETICI, FINANS; SATIS none) with filters + Excel
  export (`api/log-kayitlari/disa-aktar`, same key).
- Rendering/filters: `audit-log-display.ts` / `audit-log-filters.ts`; the date filter uses
  `toLocalDateParam`.
- **No IP here, for any role:** the list action and the export `omit` `ipAddress`, and the list
  drops `metadata.ip` (`withoutIp`, `src/lib/audit-visibility.ts`) before returning. Audit IPs are
  shown only in `/admin/logs` (column + admin Excel).
