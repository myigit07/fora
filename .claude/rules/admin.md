---
paths:
  - "src/app/admin/**"
  - "src/app/api/admin/**"
  - "src/lib/admin-secret.ts"
  - "src/lib/admin-session.ts"
  - "src/lib/catalog-provisioning.ts"
  - "scripts/provision-company-catalogs.ts"
---

# /admin ops panel

Update IN PLACE; no history.

## Auth
- `/admin` sits outside the company/session model; the data it manages is company-scoped.
- **Login:** POST `/admin/login` (`loginAdminAction`) → `startAdminSession` validates `ADMIN_SECRET`
  (`isValidAdminSecret`, constant-time `timingSafeEqual`) and sets a short-lived signed HttpOnly cookie — an HMAC of a
  marker keyed by the secret, never the secret itself.
- **Gate:** every `/admin/*` page/action + `api/admin/logs/export` calls `hasAdminSession()`.
- **Logout:** `logoutAdminAction` → `endAdminSession`.
- There is no `?secret=` query param. `proxy.ts` lets `/admin*` pass through.

## Routes
- `/admin`: company cards, plus the single top-level action "Firma Oluştur".
- `/admin/companies/new`: `createCompanyAction`. Creates the company and provisions catalogs in one
  transaction.
- `/admin/companies/[id]`: the company detail card. It contains:
  - **Kullanıcılar** (`updateUserAction`): name/email/role/active + set a new password. This is the
    ONLY user-management surface: users are created (`/admin/users/new`) and edited only here. The
    app has no user-creating action and no passive (login-less) users; its temsilci pickers just
    list the company's active users. Passwords are never shown, only overwritten. A new password
    needs BOTH fields (both empty = keep the old one; one filled = server rejects) and must pass
    `passwordPolicyError` (`src/lib/password-policy`, also on create); hashed with `BCRYPT_COST`.
  - Telefon Numaraları (WhatsApp authorizations, FINANS/YONETICI only).
  - Bildirim Ayarları (`NotificationSetting`).
  - The seven catalogs.
- `/admin/users/new?companyId=…`: reachable only from a company's Kullanıcılar section. The company
  is locked; a missing or unknown id redirects to `/admin`.
- `/admin/logs`: global audit viewer + Excel export.
- There is no public `/setup`. On an empty DB the owner bootstraps the first company + user here.

## Catalogs (company-scoped, add / activate-deactivate / reorder, NEVER deleted)
- **The seven catalogs:** ExpenseItemType (Masraf Kalemleri), ApartmentTypeOption (Daire Tipleri),
  FacadeOption (Cepheler), CurrencyOption (Para Birimleri), ApartmentFeatureOption (Daire
  Özellikleri), SiteFeatureOption (Site Özellikleri), StoreFeatureOption (Dükkan Özellikleri).
- **One implementation:** UI `managed-list-section.tsx` (`ManagedListSection`) + server
  `managed-list-service.ts` (keyed by Prisma model + audit entityType, threading `companyId`
  everywhere). Per-catalog `*-actions.ts` / `*-section.tsx` files are thin wrappers — never fork the
  logic.
- **Localized names:** the three feature catalogs also have `nameRu` + `nameEn` (opt-in
  `supportsNameRu` / `secondaryFields` → "Rusça Adı" + "İngilizce Adı" columns with inline edit via
  `updateManagedListItemLocalizedName`).
  Contract maps come from `getCatalogNameMaps` (`src/lib/contract/feature-name-maps.ts`).
- **Provisioning:** `catalog-provisioning.ts` (`provisionCompanyCatalogs`, idempotent) is the single
  source of defaults for `prisma/seed.ts`, `createCompanyAction` and the
  `scripts/provision-company-catalogs.ts` backfill.
  - `DEFAULT_APARTMENT_FEATURES` seeds the Daire Özellikleri catalog; `DEFAULT_SITE_FEATURES` /
    `DEFAULT_STORE_FEATURES` carry RU+EN names.
  - Translations are set only on first insert; existing rows are never backfilled — fill those by hand
    in /admin.

## Users
- Planned: per-company seat limits, enforced in `createUserAction` (the only user-creation path).
