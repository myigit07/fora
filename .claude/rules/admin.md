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
  (`isValidAdminSecret`, constant-time `timingSafeEqual`) and sets the session cookie
  (`__Host-fora_admin` in production; HttpOnly, Secure, SameSite=Strict, Path=/, 8h). Its value is a
  token `base64url({v,iat,exp,jti}).HMAC-SHA256(ADMIN_SECRET)` — never the secret itself.
- **Login limits + audit:** failed secrets are rate-limited before the check (`adminLoginLimits`:
  5 / 15 min per IP, 20 / hour across all IPs; `src/lib/login-limits.ts`). Every login (success,
  `invalid_secret`, one `rate_limited` row per window) and logout is audited as `entityType: ADMIN`
  with a masked IP in metadata (no companyId → tenants never see these rows).
- **Gate:** every `/admin/*` page/action + `api/admin/logs/export` calls `hasAdminSession()`, which
  verifies the signature and the absolute `exp` server-side and rejects a revoked `jti`.
- **Logout:** `logoutAdminAction` → `endAdminSession` writes the `jti` to `AdminSessionRevocation`
  (a replayed cookie is rejected), prunes expired rows, clears the cookie. Rotating `ADMIN_SECRET`
  invalidates every token.
- **Audit coverage:** every admin mutation writes an audit row (company create/rename, users,
  WhatsApp numbers, notification settings, catalog add/toggle/reorder/translations) and the audit
  Excel export logs `EXPORT` / `ADMIN`.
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
    A new password or a deactivation bumps `sessionVersion` → every app session of the user ends;
    "Tüm oturumları sonlandır" (`endAllUserSessionsAction`) does the same on demand (audited
    `SESSIONS_REVOKED`). Details: `docs/architecture/auth.md`.
  - Telefon Numaraları (WhatsApp authorizations): each number is linked to an active, non-SATIS
    user of the company (`addWhatsAppNumberAction`) and can be reassigned to another one at any
    time (`assignWhatsAppNumberUserAction`, also when the old owner is deactivated). Add / reassign
    / delete are audited with a masked phone and the old/new user.
  - Bildirim Ayarları (`NotificationSetting`).
  - The seven catalogs.
- `/admin/users/new?companyId=…`: reachable only from a company's Kullanıcılar section. The company
  is locked; a missing or unknown id redirects to `/admin`.
- `/admin/logs`: global audit viewer + Excel export — the ONLY surface that shows audit IPs
  (`ip_address` column + "IP Adresi" in the export; rows older than 12 months show the masked value).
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
