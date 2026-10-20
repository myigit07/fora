---
paths:
  - "prisma/**"
  - "src/lib/prisma.ts"
  - "src/generated/**"
---

# Prisma schema — semantics not visible in `schema.prisma`

Columns/types live in `prisma/schema.prisma`. This file records only invariants and meanings. Update
IN PLACE; no migration history.

## General
- PostgreSQL via `@prisma/adapter-pg` (`src/lib/prisma.ts` singleton). Native enums; `Decimal` =
  NUMERIC.
- Everything is `@map`'ed to snake_case; code uses camelCase.
- Migration history is a single Postgres baseline + later migrations. Never edit or delete an applied
  migration folder.
- **Enums:** Turkish-domain constants (Role, ApartmentStatus, SaleStatus, ExchangeRateType,
  PaymentMethod, SalesChannel, ExpensePayer, ContractTemplateType, ContractLanguage,
  SalesRepChangeAction, ContractPaymentEntryMode, CommissionSource, NotificationEventType,
  AuditAction, AuditEntityType). Display them via the `*_LABELS` maps.
- **Collation:** `contains` filters use `mode: "insensitive"`. Postgres sorts ç/ğ/ı/ö/ş/ü differently
  from the old SQLite order — cosmetic, leave it. ILIKE doesn't fold Turkish İ/ı; accent-insensitive
  search is out of scope.
- **Tenancy:** no automatic tenant layer. Every query filters/verifies `companyId` by hand.

## Invariants by model
- **Sale**
  - Belongs to a Contract (`contractId`, SetNull, nullable for safety).
  - At most ONE AKTIF Sale per apartment: partial unique index `sales_apartment_id_active_key`
    (`@@unique([apartmentId], where: { status: "AKTIF" })`, preview feature `partialIndexes`). İPTAL
    rows are unconstrained. The generated `SaleWhereUniqueInput` lists `apartmentId` — never
    `findUnique` by it (it is unique only among AKTIF rows).
  - No buyer column and no rep columns (`customerId`, `salesRepId`, `salesManagerId` were dropped).
  - `companyAuthorityId` ("Firma Yetkilisi") must come from the company's `CompanySalesContact` pool.
  - Pricing columns: see `satislar-sozlesmeler.md`. Derived values are never columns.
  - `commissionSource`: MANUAL vs CONTRACT_DISTRIBUTED.
  - `masrafKimOder`: a sale-level payer, distinct from the per-line `SaleExpenseItem.payer`.
  - `apartmentFeatures` = JSON array of selected option NAMES (`[]` = "Yok").
  - Proje teslim tarihi / Site özellikleri are NOT stored on Sale (read from Project).
- **Installment / Collection:** attach to EXACTLY ONE of `saleId` (DAIRE_BAZLI) or `contractId`
  (ORTAK). There is no DB CHECK; the write paths enforce it.
- **Collection / ExtraWorksCollection / CommissionPayment** (same payment shape):
  - `contractAmount` = contract currency, reduces the debt.
  - `amountEur` = real EUR at the payment-day rate.
  - `exchangeRate` = original→EUR, `contractRate` = original→contract.
  - `rateDate` = TCMB bulletin date.
  - `CommissionPayment.companyId` is nullable (mirrors AuditLog).
- **SaleExpenseItem:** `saleId` set = daire line; `saleId` null + `contractId` = "Ortak" line.
- **Contract**
  - `contractNumber` is unique per company.
  - `paymentEntryMode` locks once installments exist.
  - Currency fields: `currency` / `eurRate` (LOCKED) / `rateSource` / `rateDate`. `manualEurTotal` is a
    trace only; math uses `eurRate`.
  - `cancelledAt` is the sole cancel lock (no status enum).
- **ContractCustomer:** the single uniform buyer set; sortOrder 0 = primary for singular tags.
  `ownershipPercent` is display-only info (no financial use); for 2+ buyers the shares must total
  exactly 100 (enforced in app + server actions, not by a DB CHECK); single buyer = 100; legacy
  rows may be null (shown as an even split).
- **Sales reps:** `ContractInitialSalesRep` is immutable. `ContractCurrentSalesRep` is ≥1, active
  users only. `ContractSalesRepHistory` is append-only. User FKs use Restrict.
- **ContractCounter:** gap-free `{companyId, year}` sequence.
- **ContractTemplate:** one active row per company per (type, language). Old rows/objects are kept.
- **GeneratedContract** (append-only):
  - Single (TEKLI): `saleId` set.
  - Bundled (TOPLU): `saleId` null + `customerId` always set + `contractId` when generated from a
    Sözleşme Kartı. Apartments are listed in `GeneratedContractSale`.
  - Every new row sets `contractId` when known.
  - `language` is null on old rows.
- **SignedContractUpload:** append-only, PDF.
- **CustomerNote / ApartmentNote / AgentNote / ContractNote:** append-only (no edit/delete);
  `createdByName` is a snapshot. `ContractNote` (`contract_notes`) is the contract-level Sözleşme
  Notu; company isolation goes through the parent contract. `Sale.notes` is the separate read-only
  "Satış Notu".
- **Catalogs** (ExpenseItemType, ApartmentTypeOption, FacadeOption, CurrencyOption,
  ApartmentFeatureOption, SiteFeatureOption, StoreFeatureOption): company-scoped, unique
  `[companyId, name]`, never deleted (deactivate only). Values are stored on referencing rows as plain
  strings/names, not FKs.
- **Company:** `logoUrl` is a base64 data URI; `contactPhones` / `contactEmails` are JSON string
  arrays.
- **CompanyBankAccount:** `bankNameBranch` is deprecated and never written.
- **Agent:** `name` = "Sahibi", `firmName` = "Ünvan"; `collectionAuthorizedPerson` is free text.
- **Apartment:** `status` stores only MUSAIT↔REZERVE meaningfully (SATILDI is derived/enforced).
  Ada/Parsel/Adres come from Project. `listPriceCurrency` defaults to EUR.
- **Project:** `siteFeatures` / `storeFeatures` are JSON arrays of names. Toplam daire / tip kırılımı
  are computed, not stored.
- **AuditLog:** `companyId` / `userId` are nullable. `entityType` / `entityId` are loose (no FK). Never
  store secrets (`passwordHash`).
- **NotificationSetting:** a missing row = enabled.
- **WhatsAppAuthorization:** `phoneNumber` unique (one owner at a time); `userId` → a user of the
  same company (SetNull; NULL = not linked, never served). No role column — the bot reads the
  linked user's `isActive`/`role` live (`src/lib/whatsapp-access.ts`).
- **WhatsAppInboundMessage / WhatsAppDailyUsage:** webhook limits (`src/lib/whatsapp-limits.ts`):
  processed Twilio `MessageSid`s (PK; pruned after 180 days) and a per-company AI question counter
  keyed by Istanbul day string `YYYY-MM-DD` (Cascade on company delete).
- **User.sessionVersion / UserSessionRevocation:** app session revocation
  (`docs/architecture/auth.md`): `sessionVersion` is copied into the JWT at login (bump = end all
  devices); `user_session_revocations` holds logged-out JWT `sid`s until `expiresAt`, pruned on
  logout (Cascade on user delete).
- **AdminSessionRevocation:** logged-out /admin token `jti`s (rejected until `expiresAt`, then
  pruned on the next logout). Global, not company-scoped.
- **AuditLog `entityType: ADMIN`:** /admin login/logout/export rows; `companyId` is null.
- **TcmbRate:** a global (not company-scoped) bulletin cache with a `unit` column (JPY per 100).
