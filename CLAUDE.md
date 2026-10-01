# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

FORA (internally "Müşteri Finans Portalı" / MFP) is a multi-tenant SaaS finance portal for real
estate developers: tracking apartment sales, payment plans (taksit), collections (tahsilat), and
real-estate agent commissions. All UI text, labels, and validation messages are in Turkish.

**Always respond to the user in Turkish in this project**, regardless of the language of the prompt
you receive. (UI text, labels, commit messages, and validation messages are all Turkish too.)

## Commands

```bash
npm run dev                # start dev server (Next.js App Router)
npm run build              # production build
npm run start              # run production build
npm run lint               # eslint . (ESLint 9 flat config — eslint.config.mjs)

npm run db:migrate         # prisma migrate dev (creates + applies a migration) — see "Staging DB — safety rules"
npm run db:seed            # prisma db seed -> runs prisma/seed.ts (tsx) — FORBIDDEN on the staging DB (wipes every table)
npm run db:studio          # prisma studio
npm run generate:favicon   # regenerate favicon assets (scripts/generate-favicon.js, uses sharp)
npm run smoke:docx         # docxtemplater/pizzip smoke test (scripts/docx-smoke-test.ts) — loads a .docx, lists tags
npm run test:contract      # pure contract helpers (distributeByPriceRatio, contract numbers) — tsx + node:assert
npm run test:pricing       # fiyat/indirim/komisyon modeli (pricing.ts + planContract) — tsx + node:assert
```

There is no test framework (no jest/vitest, no `test` script). The two `test:*` scripts above are
standalone `tsx` files using `node:assert` (any failure exits non-zero). `playwright` is a
devDependency but not wired up to a script.

`postinstall` runs `prisma generate` automatically after `npm install`. `scripts/seed-yigit.ts` is
an ad-hoc, environment-specific seed (not wired to a script) — the canonical seed is `prisma/seed.ts`.

## Architecture

**Stack**: Next.js 16 (App Router) + React 19 + TypeScript, Prisma ORM (Prisma 7, driver-adapter
mode) on **PostgreSQL** (via `@prisma/adapter-pg`/node-postgres — migrated off SQLite), NextAuth.js
v4 (credentials/JWT) for auth, Tailwind CSS v4 + shadcn/ui (Radix +
`@base-ui/react`), `@react-pdf/renderer` for PDFs, `xlsx` for Excel import/export, `docxtemplater` +
`pizzip` (both MIT) for Word `.docx` contract templates (infra only so far — tag reading verified;
the fill/generate step is a later phase), Recharts for charts, react-hook-form + zod v4 for forms. **AI/messaging**: `@anthropic-ai/sdk` (Claude) powers a
WhatsApp finance assistant; `twilio` sends/receives WhatsApp messages. **Motion/visuals**:
`framer-motion`, `three` + `vanta` + `threejs-components` (WebGL backgrounds), `@tsparticles`
(particle fields), `next-themes` (dark mode, no-flash inline theme script), `nprogress` (route
progress bar), `sonner` (toasts).

> Note: this project runs Next.js **16** and React **19** (migrated from 14/18 — see the
> `upgrade/nextjs-16` merges in git history). Prefer the modern App Router / RSC patterns already in
> the codebase; don't reintroduce Pages Router or Next 14-era idioms.

**Mutations are Server Actions, not API routes.** Each feature folder under
`src/app/(app)/.../actions.ts` (plus `src/app/admin/actions.ts`)
exports `"use server"` functions that: call a guard (`requireUser`/`requireFinans` from
`src/lib/guards.ts`), `safeParse` input with a zod schema, scope every Prisma query by
`user.companyId`, mutate via `prisma.$transaction` when more than one write must be atomic, then
`revalidatePath(...)` the affected routes. Actions return `{ error }` or `{ success: true, ... }`
rather than throwing — callers branch on that shape. `src/app/api/**/route.ts` is only used where a
raw HTTP response is required (NextAuth handler, the Twilio WhatsApp webhook, Excel template
download, PDF/export download endpoints) — do not add a route.ts for something a server action can do.

**Auth & multi-tenancy**:
- `src/lib/auth.ts` — NextAuth `CredentialsProvider`, JWT session strategy (8-hour `maxAge`);
  email+bcrypt against `User.passwordHash`; `companyId` and `role` are copied onto the JWT/session
  in the callbacks. Hardened: **throws at startup if `NEXTAUTH_SECRET` is unset** (never falls back
  to the insecure default), a constant `DUMMY_PASSWORD_HASH` equalizes bcrypt timing so login can't
  be used to enumerate emails, login attempts are **rate-limited** (`src/lib/rate-limit.ts`,
  5 attempts / 15 min per email), and every login/logout (success and failure, with reason) is
  written to the audit log.
- `src/lib/session.ts` (`getCurrentUser`) / `src/lib/guards.ts` (`requireUser`, `requireFinans`,
  `requireUserPage`) — use these instead of calling `getServerSession` directly. `getCurrentUser`
  **re-fetches the user from the DB on every call** and returns null if the row is missing or
  `isActive` is false, so a deactivation or role change takes effect immediately instead of waiting
  out the JWT `maxAge`.
- **Middleware lives in `src/proxy.ts`** (Next 16 renamed the `middleware.ts` convention to
  `proxy.ts` — it shows as "Proxy (Middleware)" in the build; there is no `middleware.ts`). It is a
  lightweight **JWT-shape** gate only, via `getToken` from `next-auth/jwt` (jose, edge-safe):
  unauthenticated → `/login`, `SATIS` → `/musteri-fisi`, and `/admin*` / `/api/admin*` pass straight
  through (they run their own cookie gate). **`proxy.ts` must never import Prisma** (or anything using
  native modules / `import.meta.url`): the middleware runtime can't bundle it — Turbopack throws
  `could not convert import.meta.url to filepath` — and it can't reach the DB at the edge anyway. Any
  **DB-verified** check belongs in a Server Component / guard: e.g. bouncing an already-logged-in user
  off `/login` is done in `app/login/page.tsx` via `getCurrentUser` (returns null for a deactivated
  account, so a revoked session stays on `/login` instead of looping). The **authoritative** access
  control — DB-verified — is enforced **per-page and per-layout** (middleware is defense-in-depth, not
  the source of truth):
  - `src/app/(app)/layout.tsx` calls `getCurrentUser()` and `redirect("/login")` if unauthenticated —
    this covers the whole authenticated app shell.
  - Server Component pages use `requireUserPage()` (which `redirect()`s on no session — use this in
    pages, never in a `"use server"` action, because a page has no `catch` that would swallow the
    redirect signal; see the comment in `guards.ts`). Role restrictions are explicit per page/action
    (e.g. `if (user.role !== "FINANS") notFound()` / `redirect(...)`), and the sidebar hides items a
    role can't use via the `roles` field in `nav-items.ts`. **Render-gating is not access control** —
    every action re-checks the role server-side.
  - `/admin` is a standalone ops panel completely outside the company/session model, gated by
    `ADMIN_SECRET`. **Auth is a POST-based login, not a `?secret=` query param.** `/admin/login`
    takes the secret via POST (`loginAdminAction`), validates it with `isValidAdminSecret()`
    (`src/lib/admin-secret.ts`, constant-time `timingSafeEqual`), and on success sets a short-lived
    **signed HttpOnly cookie** (`src/lib/admin-session.ts`, an HMAC of a marker keyed by
    `ADMIN_SECRET` — never the secret itself). Every `/admin/*` page/action and the logs export route
    calls `hasAdminSession()` (cookie check) instead — the secret no longer travels in URLs, logs, or
    browser history. `logoutAdminAction` clears the cookie.
- There is no automatic tenant-scoping layer for Prisma — **every query in every action must
  manually filter/verify `companyId`**. Follow the existing pattern in `satislar/actions.ts`
  (fetch by id, then check `row.companyId !== user.companyId`) for any new mutation.

**Folder layout** (`src/`):
- `app/(app)/` — authenticated app shell (sidebar layout):
  - `satislar` — sales list/detail/new/edit + Excel import (`ice-aktar`). The **list** page is labeled
    **"Satış Sözleşmeleri"** (sidebar + header; route stays `/satislar`) and is **grouped by Contract**
    with the **"Revize" icon-accented rowSpan design**: a multi-daire `Contract` renders each daire line
    as its own **always-visible** row, joined by one **vertically-centred, rowSpan-ning "Sözleşme" cell**
    (left blue accent + `bg-muted/40`) that stacks — file-text → contract no, user → **Güncel Satış Temsilcisi** (comma-joined if several),
    calendar → **Sözleşme Tarihi** (`Contract.contractDate`), banknote → **bold contract total** (Σ of the
    group's visible sale prices). A **thicker bottom divider** (`border-b-[3px]`) marks contract-group
    boundaries; within-group dividers stay thin. A `contractId = null` sale (all sales until F2/reseed) —
    and a real Contract with one Sale — renders as a single row; the merged cell shows "—" for the number
    and the sale's own rep/date/price. **12-column set:** Sözleşme | Müşteri | Proje | Daire No | Tip | Kat
    | m² | Acente | Satış Fiyatı | Tahsilat % | Kalan Bakiye | Durum — Müşteri is per-row (the sale's contract
    buyer list; each buyer rendered as its OWN link, joined by plain " ve "/", " text); Daire No / Tip / Kat /
    m² are per-apartment, never contract-level summaries. There is
    **no standalone "Sözleşme Tarihi" column** — the date lives in the merged cell. Pagination is **per
    group** (`PAGE_SIZE` groups). Grouping is built in `page.tsx` (post-filter) via the `SaleGroup` type;
    `fetchFilteredSales` selects `contractId` + `apartment.areaM2`. **List filters** (all AND-combine): the
    live-text **Sözleşme No** (`contract.contractNumber contains` — null-contract sales never match), live
    **Müşteri Adı** / **Daire No**, the **Güncel Satış Temsilcisi** dropdown (`contract.currentSalesReps some userId`; options = active
    users + any deactivated user still assigned as a current rep, labeled "(pasif)"), **Proje** / **Daire Tipi** / **Acente** / **Tahsilat %**
    selects, a **Min/Max Sözleşme Tutarı** range (applied post-fetch on the contract total in
    `fetchFilteredSales`, so it matches the cell's shown total and drops a contract's sales together), and
    the **Sözleşme Tarihi** range (Başlangıç/Bitiş). Müşteri and Daire No cells are clickable links (to
    `/tanimlar/musteriler/[id]` and `/tanimlar/daireler/[id]`, `stopPropagation` so they don't trigger the
    row → Satış Kartı navigation). **The Sözleşme Tarihi (date-range) filter is contract-aware and is the
    same filter as the legacy Başlangıç/Bitiş one — NOT a duplicate:** in `buildSalesWhere` it becomes an
    `OR` reading `Contract.contractDate` for contracted sales and the sale's own `contractDate` for
    null-contract ones. It stays inclusive same-day: the client serializes picked dates as local
    start/end-of-day ISO instants (`toRangeStartParam`/`toRangeEndParam` from `src/lib/date-range.ts`) and
    the server parses them inclusively (`parseRangeStart`/`parseRangeEnd`) — this fixed a bug where a
    same-day `[X, X]` range excluded that day's sales (server `lte` was start-of-day) and the old
    `toISOString().slice(0,10)` shifted the day back one in +offset timezones. **Sözleşme Kartı restructure:**
    the list row-click now navigates to the **Sözleşme Kartı** (`/sozlesmeler/[contractId]`, the PRIMARY detail
    surface for a contract), NOT to a Sale — a legacy null-contract sale (`single` group, none remain
    post-reseed) has no contract and the `/satislar/[id]` route is gone, so its row stays on the `/satislar` list.
    `/sozlesmeler/[id]` (`sozlesmeler/[id]/page.tsx`) shows the contract header (No/tarih/daire·alıcı sayısı/Σ
    tutar/ödeme-modu), the contract-level actions (**Sözleşme Oluştur** — single-daire `generateContract`, multi
    `generateBundledContract`+contractId; **Müşteri Fişi İndir** — the unified contract-level PDF; **Sözleşmeyi
    Düzenle** — `ContractEditDialog`), the buyer union, an **adaptive body** (1 daire → the full `SaleCard`
    inline for zero extra hop; 2+ daireler → an apartment table with per-row `/satislar/[id]` links + buyers/
    ownership%), a Σ financial summary (+ ORTAK shared plan), and the `contractId`-keyed Sözleşme Geçmişi.
    `/sozlesmeler` (bare) redirects to `/satislar`. **The standalone Satış Kartı detail route
    `/satislar/[id]` was REMOVED (Faz 5b).** It was a thin wrapper (a breadcrumb + `SaleCard`) with **no
    unique functionality**: the shared **`SaleCard`** server component (`satislar/[id]/sale-card.tsx`) is now
    embedded per-apartment inside the **Sözleşme Kartı** accordion, so every sale's detail is reached through
    its contract. Visiting `/satislar/<saleId>` now 404s (no redirect stub); all former links (Daire Kartı,
    Satış Sözleşmeleri list, header search, Müşteri/Acente cards, dashboard, agent report) point to
    `/sozlesmeler/[contractId]` instead. **The `satislar/[id]/` FOLDER stays** — it holds `SaleCard`, the
    collection/commission/extra-works dialogs, `actions.ts`/`schema.ts`/`collection-form-fields.tsx` and the
    `generate-contract-button` — all **shared modules** imported by the Sözleşme Kartı, header search, and
    quick dialogs; only its `page.tsx` was deleted. **The single-sale EDIT route `satislar/[id]/duzenle` is
    KEPT** — it is the only surface for editing one Sale's price/discounts/installments/apartment/features
    (the Sözleşme Kartı's `ContractEditDialog` only manages buyers + add/remove daire, not this); its
    "Düzenle" entry point is the `SaleCard` button, and after save/cancel it returns to the parent Sözleşme
    Kartı (`/sozlesmeler/[contractId]`). `SaleCard` holds the per-apartment body only (Temel Bilgiler,
    collections/installments via `SaleFinancials`, ek işler, komisyon, daire özellikleri, masraf kalemleri,
    Düzenle/İptal); the contract-level concerns (Sözleşme Oluştur, Müşteri Fişi, Sözleşmeyi Düzenle, the F1
    context strip, Sözleşme Geçmişi) live on the **Sözleşme Kartı**. Plus the Step-7 additions — read-only Satış Kanalı / Acente
    Temsilcisi / Proje Teslim Tarihi (from Project) / Teslim Gecikmesi Ceza Tutarı, an editable
    sale-specific **Daire Özellikleri** editor (`sale-apartment-features.tsx`, now sourced from the
    company's `ApartmentFeatureOption` catalog — the same field is a **required multi-select** on the
    new/edit sale wizard), a repeatable
    **Masraf Kalemleri** list (`sale-expense-items.tsx`, add/remove), and read-only **Site
    Özellikleri** pulled from the Project.
    **> Sözleşme/Satış mimarisi v2 — faz durumu:** **Faz 1-3 + 5a + 5b-ön + 5b + FIFO DONE** (this doc reflects them). **Faz 1** =
    schema reshaped (`SaleCustomer` + per-apartment buyer subsets removed; buyers are the uniform contract-level
    `ContractCustomer` list; `ContractPaymentEntry`/`distributeByPriceRatio`-for-payments removed; payment mode
    renamed TEK_GIRIS→**ORTAK** with a same-project rule + permanent lock; `Installment`/`Collection` now
    attach to a Sale **or** a Contract). **Faz 2** = `fill.ts` (docx) + the sözleşme-fişi PDF now source buyer
    tags from `Contract.customers` (**v2 templates:** `{#alicilar}` = full per-buyer detail loop, `alici_`
    öneksiz; singular `{alici_*}` removed from the templates — builders keep emitting them for old-template
    backward-compat; see the `contract/fill.ts` row), no primary fallback. **Faz 3** = every read-site
    migrated to `Contract.customers` (reports, WhatsApp, PDFs, Müşteri/Daire/Satış/Sözleşme Kartı, search, audit,
    list) via the shared `saleBuyerNames`/`saleBuyerDisplayName` helpers (`src/lib/contract/buyer-names.ts`); the
    singular alici_* **detail** tags (uyruk/pasaport/anne-baba adı/adres) now read the contract's FIRST buyer in
    `fill.ts`; the deprecated **`Sale.customerId` bridge (column + relation + `syncSaleCustomerIds`) was DROPPED**
    (migration `20260905100724_drop_sale_customer_id`) after a one-time reseed wrapped every legacy null-contract
    sale in a real Contract (`scripts/f3-reseed-contracts.ts`). **Faz 5a DONE** (superseded by the 5b-ön layout revision
    below) = the first Sözleşme Kartı restructure (2-per-row daire blocks + Genel Toplam box). **Faz 5b-ön DONE** = (Görev 1)
    the Sözleşme Kartı now renders EVERY contract as **uniform, full-width daire accordion cards** (`apartment-accordion.tsx`,
    grid-rows aç/kapa animasyonu) that embed the FULL interactive `SaleCard` on expand — the 2-per-row grid is gone; the
    **Genel Toplam** box was redesigned (**D2**: dikey şelale + tahsilat halkası + yeşil panel; "Toplam Teslim Gecikme Cezası"
    kaldırıldı, multi-daire only); a contract-level **"Tahsilat Ekle"** button (`contract-collection-button.tsx` →
    `createContractCollection`) enters collections directly (tekli/ORTAK) or via a daire picker (çok-daire DAIRE_BAZLI); in
    **ORTAK** mode the embedded SaleCard hides its per-sale Taksit/Tahsilat + Fiyat-Özeti progress bar
    (`SaleFinancials.showInstallmentsAndCollections=false`), and the card adds an **"Ortak Tahsilat Listesi"** + a display-only
    **"Daire Bazlı Tahsilat (Tahmini)"** price-ratio card; the buyer dropdown opens upward (`Combobox side`). (Görev 2) the
    contract-level **Müşteri Fişi PDF** was enriched to legacy detail (per-daire fiyat kırılımı + tahsilat listesi + ek işler +
    taksit planı; ORTAK paylaşımlı plan) and given 5 layout fixes (Sözleşme No → footer, header sadeleştirme, sayfa üst-boşluk,
    EUR-dışı tahsilatta satır-içi kur). **Taksit Tahsilat Dağıtımı (FIFO) DONE** — see `installment-status.ts`:
    `computeInstallmentAllocations` her taksit için `{status, paidAmount, remaining}` + `totalOverpayment` üretir (5-durumlu
    taksonomi: ODENDI/KISMI_ODENDI/KISMI_ODENDI_GECIKMIS/GECIKMIS/BEKLIYOR); vadesi-geçen tutar artık KALAN bakiye üzerinden,
    Kalan/Fazla Ödeme her okuma-sitesinde (Satış/Sözleşme Kartı, raporlar, dashboard, WhatsApp, sözleşme fişi PDF'i, acente fişi).
    **Faz 5b DONE** = the standalone `/satislar/[id]` detail route was removed (page.tsx deleted; the `[id]/` folder kept for
    its shared modules; `[id]/duzenle` edit route kept, its redirects repointed to the Sözleşme Kartı). Every former Satış-Kartı
    link (Daire Kartı — now "Sözleşme Kartına Git", Satış Sözleşmeleri list `single` rows, header search kind:"sale" Detaylar,
    Müşteri Kartı liste, Acente Kartı + `raporlar/emlakcilar` tables, dashboard son satış/tahsilat rows) now targets
    `/sozlesmeler/[contractId]` (a legacy null-contract sale — none remain post-reseed — falls back to the `/satislar` list).
    The legacy **per-sale Müşteri Fişi** (`src/lib/pdf/musteri-fisi-document.tsx` + `api/satislar/[id]/musteri-fisi/route.ts`)
    was DELETED — the Müşteri Fişi is now ONLY the contract-level `sozlesme-fisi-document` reached from the Sözleşme Kartı (and
    the SATIS `musteri-fisi` view, which already grouped by contract). `LogoImage` (was exported by the deleted doc) moved to
    `acente-fisi-document.tsx`.
    **Faz 5c DONE** = **Sözleşme İptali (TEK iptal mekanizması).** Per-apartment cancellation was **REMOVED ENTIRELY**
    for all contract types — `cancelSale` + the `SaleCard` "İptal Et" button are gone. There is now ONE cancellation:
    **contract-level `cancelContract(contractId)`** (`contract-actions.ts`) which in one atomic transaction İPTAL's every
    AKTIF Sale in the contract + frees each apartment (→ MUSAIT) + sets `Contract.cancelledAt`/`cancelledById`; ledgers
    (installments/collections/commission) are PRESERVED (archive), never deleted; IRREVERSIBLE; ONE `CONTRACT_CANCELLED`
    audit entry (not per Sale). To cancel one apartment of a multi-daire contract you cancel the whole contract and create
    a new one for the apartments to keep (so there is NO ORTAK installment-rebalancing to handle — the Faz-5 conversion/
    rebalance flow was scrapped). A cancelled contract is **read-only**: `cancelledAt != null` is the sole lock indicator
    and **every mutation action guards on it server-side** (`isContractCancelled`/`CONTRACT_CANCELLED_ERROR` in
    `src/lib/contract/cancellation.ts`) — tahsilat (sale + contract level), komisyon, ek-iş, masraf, Daire Özellikleri,
    `updateSale`, buyer management, daire add/remove, Sözleşme Oluştur (single + bundled). UI: the Sözleşme Kartı shows an
    "İptal Edilmiş" banner (date + who) + a red badge, hides every write button (keeps **Müşteri Fişi İndir**, read-only),
    and adds the **"Sözleşmeyi İptal Et"** action; the Satış Sözleşmeleri list greys the row + tags "İptal"; header search
    tags "İptal" and suppresses its Tahsilat button. A cancelled contract's apartments free up, so the Daire Kartı simply
    shows no active sale (re-sellable).
    **Pending:** **Faz 4** = report contract-awareness (group by contractNumber).
    **Sale creation is a Sözleşme wizard now (v2):** `/satislar/yeni`
    and the Hızlı Yeni Satış dialog both render **`ContractForm`** (`contract-form.tsx`, schema
    `contract-schema.ts`, action `createContract` in `contract-actions.ts`) — a 4-step wizard (Sözleşme
    Bilgileri / Daireler / Ödeme & Taksit / Notlar) that ALWAYS creates a real `Contract` (+ gap-free
    `contractNumber`) wrapping 1..N daire line items. The single-daire case looks like the old form; an
    **"+ Başka Daire Ekle"** affordance reveals the multi-daire flow. **Buyers are entered ONCE at the
    contract level** (`buyers-field.tsx`, in the "Sözleşme Bilgileri" step) as a **plain ordered list** with
    an optional per-buyer ownership% — **NO user-facing "primary"**; the list applies uniformly to every daire
    (v2). Each daire is a `DaireCard` (`daire-card.tsx`) with its OWN apartment, pricing, and Daire Özellikleri
    (no buyer inputs). Contract-level fields (channel/acente/temsilciler/firma yetkilisi/tarih) are entered
    once. **Payment mode** (`Contract.paymentEntryMode`) shows only for 2+ daires: DAIRE_BAZLI = a per-daire
    taksit table; **ORTAK** = one shared schedule attached to the Contract (NOT split — `Installment.contractId`
    set, `saleId` null). **ORTAK is disabled/hidden unless all daires share one Project** (live-checked in the
    wizard + enforced server-side). **Negotiated commission** (ACENTE_ILE & 2+ daires, optional) distributes a
    single total by price ratio → each Sale's `commissionAmount` + `commissionSource = CONTRACT_DISTRIBUTED`
    (the ONLY remaining use of `distributeByPriceRatio`). All figures go through the pure, cent-exact planner
    `src/lib/contract/plan.ts` (`planContract`), which also drives the form's live price display.
    **Wizard layout (2026-10-01):** `/satislar/yeni` passes `showSummary` → a two-column layout with a
    right **`ContractSummaryPanel`** (`contract-summary-panel.tsx`, DISPLAY-ONLY: channel/acente/date/currency/
    buyers, per-daire sale price, commission, contract total, taksit total + match; EUR equivalent only in
    MANUEL rate mode — values come from the form's existing watches + `livePlan`, it writes nothing and never
    triggers validation). The panel is `sticky` under the header; because the app layout's `<main>` carries
    `overflow-y-auto` (which makes `main` the sticky scroll container although the WINDOW scrolls), the page
    adds a **page-scoped** rule `main:has([data-contract-wizard-page]){overflow-y:visible;overflow-x:clip}` —
    no other page is affected. The **Hızlı Yeni Satış dialog has NO summary panel** (`showSummary` off).
    **Pricing groups:** `SalePricingFields` renders `PricingGroup` boxes in a fixed order — Liste Fiyatı
    (Brüt+Net) → Satış ve Komisyon → İndirimler (otomatik) → Baz Fiyat (otomatik, ALWAYS below the
    discounts); the 5th group "Ek İşler, Ceza ve Masraflar" uses the same exported `PricingGroup`. Computed
    groups: dashed border + "Otomatik" badge, read-only values gray/dashed; manual inputs white (`--card`,
    dark: `--background`; selector `input`/`[role=combobox]` because `FormControl` rewrites `data-slot`).
    `DaireCard` has a numbered header strip + blue left accent. This grouped look applies EVERYWHERE the
    components are used — wizard, Hızlı Yeni Satış dialog, Sözleşme Kartı "Daire Ekle", Satış Kartı edit
    form (one component, one look; no layout modes). **Step strip:** a SEPARATE card above the form (and
    above the summary panel), boxed-number style, shared by all 4 steps and the Hızlı Yeni Satış dialog
    (completed steps clickable, future steps disabled). **Step 1 (Sözleşme Bilgileri) has its own
    side-label layout** (`step-section.tsx`: title + description LEFT, fields RIGHT in a 6-col grid; Satış
    Kanalı / Sözleşme / Alıcılar separated by a thin `Separator`; Firma Yetkilisi + İlk Satış Temsilcisi
    full rows; manual controls white like the PricingGroup rule) — unlike steps 2–4, which use the
    `PricingGroup` boxes / daire cards. **Deferred:** removing `overflow-y-auto` from the global
    `<main>` (which would fix sticky app-wide) is intentionally postponed — a separate decision. **Contract
    editing (Part C):** the Sözleşme Kartı hosts a FINANS-only **"Sözleşmeyi Düzenle"** dialog
    (`contract-edit-dialog.tsx`) to **manage the contract-level buyers** (`setContractBuyers` — add/remove/
    reorder/ownership%, applied to every Sale), **add a daire** (`addApartmentToContract` — inherits the
    contract's buyers + its own MANUAL commission; DAIRE_BAZLI → its own installments, ORTAK → same-project-only, joins
    the shared plan), and **remove a daire** (`removeApartmentFromContract` — the Sale is never deleted; moved to
    its own new single-line Contract with a copy of the buyer list; **BLOCKED for ORTAK contracts** — to split an ORTAK
    contract, cancel it (Faz 5c) and create new ones. Every edit action here is also blocked on a cancelled contract).
    `masraf` stays OUT of the create/edit wizard (Satış Kartı). **`sale-form.tsx`
    / `createSale` / `updateSale` remain for single-sale EDIT** (the `[id]/duzenle` page); `updateSale` keeps the
    contract's buyer list consistent via `reconcileContractPrimaryBuyer`.
    **Excel import (`ice-aktar`) also contract-wraps** each imported sale (single-line Contract +
    contractNumber + one `ContractCustomer`), so imports never land with contractId=null. Price columns:
    **Liste Fiyatı (Brüt)** (legacy header "Liste Fiyatı (EUR)" still accepted), optional **Liste Fiyatı
    (Net)** (blank → auto × 0,85; filled → manual), **Satış Fiyatı**, optional **Komisyon Tutarı** (only
    with an Acente). ⚠️ Known gap (pre-existing, not yet fixed): the importer does not set `salesChannel`,
    so an imported sale's commission stays hidden by the ACENTE_ILE gate everywhere.
    **Buyer reads (v2/Faz 3):** the Müşteri Kartı (detay + liste), Toplu Sözleşme generation, global search, and
    the WhatsApp customer-balance lookup all resolve a customer's sales via `customerIsBuyer` (the contract's
    uniform `ContractCustomer` list — every buyer, no "primary" distinction; see `customer-sales-where.ts`). The
    per-daire buyer set was removed, so a co-owned sale attributes to every buyer uniformly.
    New sale fields are set in the wizard (Satış Kanalı + Acente Temsilcisi in "temel", ceza tutarı in "fiyat"). It also
    hosts **contract generation** (Phase 2): a **"Sözleşme Oluştur"** button (FINANS only,
    `generate-contract-button.tsx` → `generateContract` action) fills the company's active
    `ContractTemplate` with this sale's data via `src/lib/contract/fill.ts`, stores the filled `.docx`
    in R2, records a `GeneratedContract` row + audit log, and downloads the file; a **"Sözleşme
    Geçmişi"** section lists prior generations with presigned download links (visible to all sale
    viewers). The dialog shows non-blocking pre-generation warnings (missing/empty contract fields, a
    prior-generation notice, or a "no active template — upload one in Firma Kartı" message) but never
    hard-blocks. The customer name (the "Müşteri" field) links to that customer's Müşteri Kartı, and a
    **"Müşteri Kartına Git"** button sits in the top action row (alongside "Sözleşme Oluştur"); both
    link to the real `/tanimlar/musteriler/[id]` URL and are shown to **every** role — for SATIS the
    click just hits the Müşteri Kartı's existing PII guard (`redirect("/musteri-fisi")`), so there is
    **no role special-casing** on the link itself. **Sale role access is unchanged and intentionally
    NOT SATIS-blocked** (`requireUserPage`, edits gated by FINANS) — SATIS legitimately reads sales
    here and via `/musteri-fisi`. The Daire Kartı
    (`tanimlar/daireler/[id]`) shows a read-only **Satış Bilgileri** section pulled live from the
    apartment's ACTIVE (status AKTIF) sale — fully hidden when there is no active sale.
  - `raporlar` — reports/charts. **Split into five dedicated routes** (previously one tabbed page),
    each its own sidebar link under an expandable "Raporlar" parent: `raporlar/satis` (Satış Raporları),
    `raporlar/tahsilat-alacak` (Tahsilat & Alacak Raporları — its **Tahsilat Vadesi Geçmiş** section has a
    Görünüm toggle: **Sözleşme Bazlı** (default, `computeOverdueContracts` — consolidates a contract's daireler
    into one row, right for an ORTAK contract; the Sözleşme No links to `/sozlesmeler/[id]`) vs **Daire/Müşteri
    Bazlı** (`computeOverdueCustomers`, per-apartment); both views sum to the same total — no double-counting.
    The other 4 report routes stay per-apartment/project/agent/rep, deliberately), `raporlar/acente-komisyon` (Acente &
    Komisyon Raporları), `raporlar/gerceklesen-tahsilat` (Gerçekleşen Tahsilat Raporu), and
    `raporlar/satis-ekibi` (Satış Ekibi Raporu). Bare `raporlar/` **redirects** to `raporlar/satis`. All
    five share one data loader (`raporlar/get-report-sales.ts` → the single `loadSalesForReports`, see
    "Report data loader" below) + shell (`report-page.tsx`), and each
    lazy-loads its recharts tab via `report-view.tsx` (per-route code-split). Data shaping still lives in
    `raporlar/aggregations.ts` (also reused by the WhatsApp bot); the `raporlar/emlakcilar/[agentId]`
    agent drill-down is unchanged.
    **> Reporting Faz R1 — ORTAK doğruluğu + komisyon tutarlılığı DONE:** ORTAK sözleşmelerin taksit/tahsilatı
    sözleşme-seviyesinde (`Installment/Collection.contractId`, `saleId` NULL) durur, per-Sale okumalarda görünmezdi —
    her rapor + dashboard ORTAK için €0 tahsilat/kalan=tam fiyat/overdue=0 gösteriyordu. **Fix:** üç `SaleForReports`
    üreticisi (`get-report-sales.ts`, dashboard `app/(app)/page.tsx`, WhatsApp `whatsapp-ai.ts`) artık
    `buildOrtakLedgers` (→ `contract/ortak-report-ledgers.ts` + `ortak-report-distribution.ts`) ile ORTAK sözleşme
    figürlerini dairelere **satış-fiyatı oranıyla kuruş-tam** dağıtıyor: `totalCollected` + taksit satırları (vade
    korunur → FIFO/overdue per-Sale çalışır, ORTAK artık Vadesi Geçmiş'te de görünüyor). Sadece görüntü/agregasyon —
    hiçbir şey kalıcı yazılmaz; Sözleşme Kartı "Daire Bazlı Tahsilat (Tahmini)" kartıyla aynı oran-semantiği.
    **Gerçekleşen Tahsilat / Son Tahsilatlar listesi İSTİSNA:** ORTAK ham tahsilat OLAYI bölünmez — temsilci daireye
    tam tutar+tarihle bağlanır, "Dxx, Dyy (Ortak) · Sözleşme No" tek satırı olarak gösterilir (arama çubuğundaki ORTAK
    satır deseni gibi); overdue rozeti sözleşme-toplamı overdue'yu gösterir. KPI toplamları dağıtılmış figürlerle
    değişmeden kalır. **Komisyon `salesChannel` tutarlılığı:** `computePerAgentSummary` + `computeDashboardTotals`'ın
    komisyon toplamı artık `salesChannel === "ACENTE_ILE"` kapılı (`SaleForReports.salesChannel` eklendi) —
    `getAgentSalesWithCommission` (Acente Kartı) ile birebir; stray-agentId direct/legacy satırlar artık komisyona
    sızmıyor (Acente & Komisyon raporu ile Acente Kartı 0-drift).
    **> Reporting Faz R2–R5 (rapor içi eklemeler) DONE:** **R2** — Satış Ekibi'nden bilgi-amaçlı Satış Sorumlusu
    (salesRep) alt-raporları kaldırıldı (`salesRepId/Name` `SaleForReports`'tan da düştü). **Madde 3 (2026-09-27):**
    Satış Ekibi raporu artık **Güncel Satış Temsilcisi** (`SaleForReports.currentSalesReps`, çoklu) üzerinden —
    **tam sayım**: paylaşılan satış her temsilcinin satırında TAM sayılır (satırlar toplanmaz; "Paylaşılan" sütunu +
    dipnot), `getCurrentSalesReps` selector'ı `PersonRef[]` döndürür. **R3** — Satış Raporları 4 kartı tam-genişlik dikey istif + kart içi grafik-yanında-liste (Tahsilat & Alacak
    deseni). **R4** — Vadesi Geçmiş raporuna Müşteri Adı / Daire No metin filtreleri (contains, Sözleşme Bazlı'da birleşik
    daire listesine) + 15 satır "Devamını Gör" sayfalama. **R5** — Satış Raporları'na **Son Yapılan Satışlar** (sözleşme
    başına tek satır, çok-daire birleşik "D23, D38", en yeni `contractDate` üstte, 15+Devamını Gör); Acente & Komisyon'a
    **Proje Bazlı Komisyon Özeti** (`computePerProjectCommission`, aynı `ACENTE_ILE` kapısı) + **Komisyon Detay Bilgisi**
    (kademeli Proje→Daire; ORTAK dairede sözleşmedeki tüm daireleri birlikte gösterir); Acente Bazlı Komisyon Özeti'nden
    "Daire Tipleri" sütunu (+ ölü `apartmentTypes` alanı) kaldırıldı. `SaleForReports`'a `paymentEntryMode` eklendi.
    **> Reporting Faz R6-A + R6-B (dışa aktarma) DONE:** **R6-A** — beş rapor sayfasında Excel dışa aktarma paritesi
    tamamlandı (Excel KALICI OLARAK yalnız-veri; grafik yok): Satış Raporları'na Son Yapılan Satışlar sayfası; Vadesi
    Geçmiş dışa aktarımı görünüm+filtre-duyarlı (Sözleşme/Daire Bazlı, aktif metin filtreleriyle); Acente & Komisyon'a
    KPI + Proje Bazlı Komisyon + Komisyon Detay sayfaları; Satış Ekibi'ne Temsilci Aylık Performans sayfası. **R6-B** —
    **paylaşılan PDF dışa aktarma altyapısı** kuruldu (blok modeli + `ReportPdfDocument` + POST route + `useReportPdfExport`
    hook + `ExportButtons` + istemci grafik→PNG yakalama — bkz. Key modules `pdf/` + `raporlar/` altındaki dosyalar) ve
    **Satış Raporları referans olarak** tam bağlandı (5 alt-rapor). PDF ekrandaki filtre + sayfalama durumuna uyar; grafik
    yalnız grafik görünümü aktifken gömülür (SVG→PNG). Ek düzeltmeler: ayırt edilebilir `PIE_PALETTE`; her bölüm PDF'te
    yeni sayfada (`break`); PDF Son Yapılan Satışlar ekrandaki "Devamını Gör" satır sayısına uyar + "X / Y satır" notu.
    **Pasta grafiği PDF'te NATIVE (vektör) çizilir** — istemci SVG→PNG yakalaması dilim-dışı etiketleri kaybettiği için
    (kırpılma değil; capture yolu pasta etiketleri için güvenilmez): dilimler + leader-line + dilim-dışı etiketler
    `ReportPdfDocument` içinde `@react-pdf` `Svg/Path/Line/Text/Circle` ile sunucuda çizilir (`section.pie` yapısal verisi;
    `chart` PNG yolundan ayrı). Renkler ekrandaki `PIE_PALETTE` ile birebir; sadece dilim başlangıç açısı/yönü recharts'tan
    farklı (kozmetik, veri/renk/etiket eşlemesi doğru). **R6-C DONE** — PDF dışa aktarma kalan 4 rapor sayfasına da (Tahsilat
    & Alacak, Acente & Komisyon, Gerçekleşen Tahsilat, Satış Ekibi) aynı paylaşılan altyapıyla yayıldı (`ExportButtons` +
    `useReportPdfExport` + `buildPdfModel` + chart ref-div sarma; grafik yalnız grafik görünümünde gömülür, liste görünümü
    tablo-only). PDF ekrandaki aktif filtreleri + sayfalama durumunu ("X / Y satır" notu) yansıtır; ORTAK birleşik-satır
    konvansiyonu (Vadesi Geçmiş Sözleşme Bazlı, Gerçekleşen "Dxx, Dyy (Ortak)", Komisyon Detay ORTAK) korunur. Vadesi Geçmiş
    PDF↔Excel aynı filtre için birebir tutarlı doğrulandı. **Böylece planlanan tüm rapor fazları (R1–R6-C) tamamlandı;
    kalan tek faz R7 (SATIS rolü erişim kısıtı).**
  - `log-kayitlari` — company-scoped audit log viewer (YONETICI/FINANS only) with filters + Excel
    export (`api/log-kayitlari/disa-aktar`). Reached via a link at the bottom of the Firma Bilgileri
    page (`tanimlar/firma-ayarlari`), not the sidebar (removed from `nav-items.ts`).
  - `tanimlar` — settings: `projeler`, `daireler`, `emlakcilar`, `musteriler`,
    `firma-ayarlari` (the **Firma Kartı** — see below). **User management is NOT here anymore
    (Part C):** the in-app `kullanicilar` page (list + add + edit role/active/email/password) was
    **removed** — the route 404s, the "Kullanıcılar" nav item is gone, and `createUser`/`updateUser`
    were deleted from `kullanicilar/actions.ts`. **All user add/remove/edit now happens EXCLUSIVELY in
    the ADMIN_SECRET-gated `/admin` panel.** The `kullanicilar/` folder is kept only for
    `createQuickSalesManager` (the sale form's "Yeni Satış Temsilcisi Ekle" passive-user quick-add)
    and its schema. `musteriler` is the **Müşteri Kartı** (Customer
    Card) area: a list plus a per-customer detail page (`musteriler/[id]`) with photo + passport-PDF
    uploads (R2) and a history-tracked customer note (see below). When the customer has one or more
    sales, the card shows a concise **"Satış Bilgileri"** summary table (Proje / Daire No / Satış Fiyatı
    / Durum, the Daire No linking to that apartment's Daire Kartı) and a **"… Kartına Git"** button per
    distinct apartment in the header action row (linking to `/tanimlar/daireler/[id]`). The detail card also hosts **"Toplu
    Sözleşme Oluştur"** (FINANS only, shown when the customer has **2+ sales** total) — a checkbox
    dialog (AKTIF sales pre-checked, İPTAL shown-but-unchecked) that calls `generateBundledContract`
    to fill the company's active **TOPLU** template with all selected apartments in one `.docx`, plus a
    **"Toplu Sözleşme Geçmişi"** section; both mirror the Satış Kartı single-sale pattern. FINANS read/write, YONETICI
    read-only, SATIS blocked (`redirect("/musteri-fisi")`). The **list** page has client-side,
    AND-combinable filters (unpaginated, so all rows load and filtering is instant): free-text
    Ad/Telefon search, Proje, Satın Alma Durumu (aktif satışı olanlar / hiç satışı olmayanlar), Ana
    Uyruk, and a Sözleşme tarihi (contractDate) range; a **"Daire Bilgisi"** column shows each of the
    customer's sales as `Proje Adı — Daire {unitNo}` linking to its own Satış Kartı (`/satislar/[id]`),
    "(İptal)" tagged for cancelled sales, "—" when none. **Customer↔Sale is one-to-many** (a customer
    can own several apartments across projects), so the column stacks every sale, not just one. `projeler` is likewise the **Proje
    Kartı** (Project Card) area: a list plus a per-project detail page (`projeler/[id]`) with location
    /land/block fields, a "Site özellikleri" checkbox list, a manual completion percentage, and
    computed (never stored) Toplam daire adedi + Daire tipi kırılımı; same role gating (SATIS blocked).
    `daireler` is likewise the **Daire Kartı** (Apartment Card) area: a filterable list (kept quick
    inline add/edit + bulk add) plus a per-apartment detail page (`daireler/[id]`). The card shows the
    linked project's Ada/Parsel/Adres read-only (single source of truth is the Proje Kartı), Tip and
    Cephe as catalog dropdowns (ApartmentTypeOption / FacadeOption), Brüt/Net m², banyo/balkon adedi,
    liste fiyatı (manual, independent from any sale), a "Daire planı" R2 upload, and a history-tracked
    "Daire notları" (`ApartmentNote`, "Daire Not Tarihçesi" modal). A plan is REQUIRED at create time
    (single-add dialog) but not on edit and not retroactively (bulk-add **and Excel import** are exempt).
    Same role gating (SATIS blocked; the `daireler` list page also now redirects SATIS). **Status
    (MUSAIT/SATILDI/REZERVE) is DERIVED for display, not read raw:** the list + card compute the shown
    status from actual active-sale existence (`deriveDisplayStatus`: an AKTIF sale → "Satıldı"; else the
    stored REZERVE flag → "Rezerve"; else "Müsait") — so a stale `Apartment.status='SATILDI'` with no
    active sale never shows as sold. The stored field only carries the MUSAIT↔REZERVE distinction: the
    edit dropdowns offer **only Müsait/Rezerve** ("Satıldı" is system-derived, never hand-set, and the
    dropdown is disabled for an apartment with an active sale), and the write paths enforce the invariant
    (`createApartment`/`updateApartment`/`updateApartmentCard`: an apartment with an AKTIF sale is locked
    to SATILDI; a stray manual SATILDI with no active sale is coerced to MUSAIT). A one-time repair script
    `scripts/fix-stale-apartment-status.ts` (default dry-run, `--apply` to write) realigns any legacy
    stored drift. REZERVE = "still available, just flagged" — a reserved apartment IS selectable in the
    sale/contract wizard (it stays MUSAIT+REZERVE in the picker query, tagged "· Rezerve") and the wizard
    only shows a **non-blocking** "Bu daire rezervedir" warning; the server guards reject only SATILDI.
    **Excel bulk import** (`daireler/ice-aktar` + `api/tanimlar/daireler/sablon`) mirrors the sales
    importer (`ImportClient`/`validateApartmentRows`/`importApartments`): a downloadable template covering
    the full field set, name-based Proje / **Tip / Cephe catalog matching** (a value not in the company's
    `ApartmentTypeOption`/`FacadeOption` catalog rejects the row — catalog is fixed), **create-only** (an
    existing unitNo in a project rejects the row), plan not required, status Müsait/Rezerve only (SATILDI
    rejected). Reached via an "Excel'den İçe Aktar" button on the list (FINANS/SATIS write). `firma-ayarlari` is the
    **Firma Kartı** (Company Card) area — a single page that enriches the tenant's own `Company` row
    (NOT a new entity): Unvan (reused `Company.name`), Adres, repeatable İletişim No / E-mail (JSON
    arrays), Firma Yetkilileri (many-to-many to existing users via `CompanySalesContact` — the pool the per-sale "Firma Yetkilisi" dropdown draws from), a
    repeatable Banka Hesapları list (`CompanyBankAccount` rows added/removed via a modal; each has
    Para birimi from the `CurrencyOption` catalog + Banka adı-şubesi + IBAN + Swift), the existing
    logo upload, and a **Sözleşme Şablonları** section (two slots — "Tekli" / "Toplu Sözleşme
    Şablonu" — upload/replace the company's own Word `.docx` templates; `ContractTemplate`, one active
    per company PER type, R2-stored, each shows the active template's file name + upload date +
    uploader with a download link). **Access model differs from the other cards** (it has always been its own): FINANS
    read/write, YONETICI read-only, and — new in Step 5 — SATIS is now blocked (`redirect`) since the
    card exposes bank/IBAN details. The Banka Hesabı Ekle modal is the SHARED
    `src/components/bank-account-dialog.tsx` (schema `src/lib/bank-account-schema.ts`) reused by the
    Acente Kartı too — not forked. `emlakcilar` is likewise the **Acente Kartı** (Agency Card) area:
    a list (kept quick inline add/edit) plus a per-agent detail page (`emlakcilar/[id]`) enriching the
    existing `Agent` row (NOT a new entity). The card has Ünvan (reused `Agent.firmName`) + **Sahibi**
    (the `Agent.name` column — UI label relabeled from "Ad Soyad" to "Sahibi"; the underlying field,
    validation, and all its other uses stay as-is) / Vergi No / Telefon / E-posta / Yasal Adres /
    **Yetkili Personel** (`collectionAuthorizedPerson`, free text, an external agency-side person, NOT a
    system user — UI label relabeled from "Komisyon / Tahsilat Yetkilisi") / Komisyon Oranı Notu, an
    İmza Sirküleri R2 upload,
    a repeatable Banka Hesapları list (`AgentBankAccount`, shared modal + `CurrencyOption` catalog),
    a repeatable Ofis Adresleri list (`AgentOfficeAddress`, separate from the single Yasal Adres), and
    a history-tracked "Acente notları" (`AgentNote`, "Acente Not Tarihçesi" modal). Same role gating
    as the other financial cards: FINANS read/write, YONETICI read-only, SATIS blocked (the
    `emlakcilar` list page also now redirects SATIS). **Terminology:** the entity is surfaced in ALL
    user-facing Turkish text as **"Acente"** (never "Emlakçı") — but the `Agent` model, the
    `emlakcilar`/`raporlar/emlakcilar` route + folder names, and the Prisma field `agent*` are kept as
    is. The sale-import Excel column is now "Acente Adı" (the parser still accepts the legacy
    "Emlakçı Adı" header for backward compatibility). The card also hosts a **"Satışlar ve
    Komisyonlar"** table (Proje / Daire / Satış Tarihi / Güncel Satış Temsilcisi / Satış Fiyatı /
    Toplam-Ödenen-Kalan Komisyon + a Toplam row) sourced from `src/lib/agent-commissions.ts`
    (`getAgentSalesWithCommission` — the agent's **AKTIF + `ACENTE_ILE`** sales with per-sale
    commission paid/remaining; **shared with** the `raporlar/emlakcilar/[agentId]` drill-down so the
    logic lives in one place). Since the page is `force-dynamic` and `createCommissionPayment`
    `revalidatePath`s the agent card, a new commission payment added from the Satış Kartı shows up here
    with no manual reload. An **"Acente Fişi PDF İndir"** button (FINANS/YONETICI only) hits
    `/api/tanimlar/emlakcilar/[agentId]/acente-fisi` (see the API section) — a per-agent commission
    statement mirroring the Müşteri Fişi document family.
- `app/(app)/page.tsx` — the dashboard (**Genel Bakış**; the sidebar's top item, renamed from "Kontrol
  Paneli"). Same route/page.
- `app/login` — the only public page. **There is no `/setup` first-run flow** (removed): the
  old public "İlk Kurulum" page let anyone reaching the URL on an empty DB create the first
  company+admin. Company creation is now owner-only via the ADMIN_SECRET-gated `/admin` panel
  (`/admin/companies/new` + `/admin/users/new?companyId=…`). On an empty DB the login form just
  renders (no `companyCount → /setup` redirect); the owner bootstraps the first company + user in
  `/admin`. **`/login` and `/hakkinda` are exempt from the design-v2 (light-first) visual system:**
  their wrappers carry the `.legacy-theme` class (scope at the end of `src/app/globals.css` — old dark
  tokens + Plus Jakarta font), so they stay pixel-identical to the old dark look. Don't apply the new
  design tokens/styles to these two pages unless a redesign of them is explicitly requested.
- `app/hakkinda` — public "About/Hakkında" marketing page with a decorative WebGL
  hero: `TubesBackground` (`src/components/ui/neon-flow.tsx`) lazy-loads the
  `threejs-components` "tubes" cursor effect (glowing neon tubes that follow the
  cursor; click recolours them). **Note on the CSP `eval` warning:** this effect's
  bundled `three` **does** contain a single `new Function` — but it lives in
  three.js's **optional `ScriptableNode`** (a node-scripting feature) which the tubes
  effect **never instantiates** (dead/unreachable code in this path), so the
  production CSP (`script-src` without `'unsafe-eval'`) blocking it has **zero visual
  or functional effect** — the animation renders and works identically. An earlier
  attempt to "remove the eval" replaced the whole hero with a plain background /
  a from-scratch raw-WebGL reimplementation; both were **reverted** as unnecessary
  (the eval was never in the render path — CSP was already protecting us at no cost),
  and the page is back to the original `TubesBackground`. The **Login page keeps its
  own `VantaNetBackground`** (plain `three`, genuinely eval-free) untouched.
- `app/musteri-fisi` — the restricted SATIS-role view (sales list + "Müşteri Bilgilendirme Formu"
  PDF download only).
- `app/admin` — standalone ops panel gated by the admin session cookie (see Auth above; login at
  `/admin/login`). Restructured in Faz 1b into a **card-based, per-company route structure** (no more
  single mega-page):
  - **`/admin`** — the **company list** (cards). Only one top-level create action: **"Firma Oluştur"**.
  - **`/admin/companies/new`** — **create a company** (its own page). On submit it creates the company
    and provisions its default catalogs (see below) in one transaction.
  - **`/admin/companies/[id]`** — the **company detail card**, everything scoped to that one company:
    Kullanıcılar (list + edit **name/email/role/active + set a new password** — `updateUserAction`;
    Part C/D: this is now the ONLY user-management surface, so the edit form covers everything the
    removed in-app page did, including **passive→real-account conversion** via changing the placeholder
    `@pasif.fora.local` email + assigning a real password; the current password is never shown/decrypted,
    only overwritten), Telefon Numaraları (WhatsApp authorizations), Bildirim
    Ayarları (`NotificationSetting` toggles), and the seven managed catalogs. Users, phones and
    notification settings were already company-scoped in the schema — Faz 1b only relocated their UI
    here.
  - **`/admin/users/new?companyId=…`** — **create a user**, reachable **only** from a company detail
    page's Kullanıcılar section (never a top-level button). The company is fixed by the route param
    (shown locked, no selector); the page redirects to `/admin` if `companyId` is missing/unknown.
  - **`/admin/logs`** — the global audit-log viewer + Excel export (`api/admin/logs/export`).
  The seven managed catalogs — the **expense-item catalog** (Masraf Kalemleri), **apartment-type
  catalog** (Daire Tipleri), **facade catalog** (Cepheler), **currency catalog** (Para Birimleri),
  the **apartment-feature catalog** (Daire Özellikleri — `ApartmentFeatureOption`, source for the
  new-sale form's required "Daire Özellikleri" multi-select), the **site-feature catalog** (Site
  Özellikleri — `SiteFeatureOption`, source for the Proje Kartı "Site özellikleri" checkboxes), and
  the **store-feature catalog** (Dükkan Özellikleri — `StoreFeatureOption`, source for the Proje Kartı
  "Dükkan özellikleri" checkboxes) —
  are **company-scoped**: each is edited from the company detail card and supports add /
  activate-deactivate / reorder, no delete. All seven share one implementation — the client UI is
  `managed-list-section.tsx` (`ManagedListSection`) and the server logic is `managed-list-service.ts`
  (keyed by Prisma model + audit entityType, **threading `companyId` through every read/write**); the
  per-catalog `*-actions.ts` / `*-section.tsx` files are thin wrappers, so the logic is never forked.
  **`ApartmentFeatureOption`, `SiteFeatureOption` and `StoreFeatureOption` additionally carry optional `nameRu` + `nameEn`**
  (Russian / English name → contract `{esya_adi_ru}`/`{esya_adi_en}`, `{ozellik_adi_ru}`/`{ozellik_adi_en}`), surfaced
  via `ManagedListSection`'s opt-in `secondaryFields` ("Rusça Adı" + "İngilizce Adı" columns: add inputs + per-row
  inline edit) and `supportsNameRu` (which enables both); `updateManagedListItemLocalizedName(key, config, field)`
  edits either. The other catalogs are name-only.
  The panel's own auth is still outside the tenant/session model (cookie, not a user session), but the
  data it manages is company-scoped.
- `app/api/` — the few real HTTP routes: NextAuth (`api/auth/[...nextauth]`), the Twilio WhatsApp
  webhook (`api/whatsapp`), Excel template + export downloads (sales `api/satislar/sablon` **and
  apartments `api/tanimlar/daireler/sablon`** — the Daireler bulk-import template), the **contract-level unified Müşteri Fişi
  PDF** (`api/sozlesmeler/[id]/musteri-fisi` — all buyers + one row per apartment + contract-level Σ totals +
  shared/per-daire installment plan; `src/lib/pdf/sozlesme-fisi-document.tsx`; company-scoped, never shows
  commission) — this is the **ONLY** Müşteri Fişi now; the legacy per-sale `api/satislar/[id]/musteri-fisi`
  route and its `musteri-fisi-document.tsx` were **DELETED in Faz 5b** (the SATIS `musteri-fisi` view already
  groups by contract and downloads the contract-level doc). The
  Daireler/Acenteler (agents) list-PDF endpoints, and the per-agent **Acente Fişi PDF**
  (`api/tanimlar/emlakcilar/[agentId]/acente-fisi` — a commission statement; **FINANS/YONETICI only**,
  returns 403 for SATIS, company-scoped). **ORTAK-aware:** like the reports (R1), it reads each
  apartment's tahsilat/taksit via `buildOrtakLedgers` for ORTAK-contract sales (whose ledgers live at
  `Contract` level, `saleId` NULL) so the daire row shows the distributed collected/overdue/remaining
  instead of €0; DAIRE_BAZLI sales keep the per-Sale relation. (Fixed a bug where ORTAK rows showed 0
  tahsilat / full remaining.)
- `lib/` — see the "Key modules" table below.
- `components/ui/` — shadcn/ui primitives + custom animated components (light-beam-button,
  glowing/light-beam search bars, spotlight, neon-flow, sparkles, animated-counter, vanta-net-
  background, collection-progress-bar, etc.). `components/layout/` — sidebar/header/mobile-nav shell,
  route progress bar, page transitions, `nav-items.ts`, and the **global header search**
  (`header-search.tsx` → `search-actions.ts`). **Search behavior:** matches a Sale by ANY contract
  buyer's name, apartment no, **OR contract number** (full `2026-0088` or partial `0088`); every
  result row shows its **Sözleşme No**. An **ORTAK contract collapses to ONE row** regardless of how
  many of its apartments match (deduped by contractId; the row lists ALL its apartment nos, e.g.
  "Daire D23, D38") — its "Detaylar" → `/sozlesmeler/[contractId]` and its inline "Tahsilat" button
  creates a **contract-level** collection (`createContractCollection`, `CollectionDialog` contractId
  mode). A DAIRE_BAZLI/legacy row stays per-apartment: "Detaylar" → `/satislar/[id]`, "Tahsilat" →
  per-Sale `createCollection` (`QuickCollectionDialog`). `components/` root — cross-feature dialogs
  (`quick-sale-dialog`, `quick-collection-dialog`) and `audit-log-changes`.
- `hooks/` — shared client hooks: `use-is-mobile.ts` (`useIsMobile`, `matchMedia(max-width:767px)` —
  e.g. suppresses the Combobox search auto-focus on mobile so the keyboard doesn't pop before the
  options are visible) and `use-keyboard-aware-dialog-scroll.ts` (`useKeyboardAwareDialogScroll(enabled)`
  — on mobile, scrolls a focused field to near the top of a dialog marked `data-keyboard-aware`, and
  re-runs on `visualViewport` resize so the on-screen keyboard can't cover the active field; used by the
  quick-add dialogs).
- `types/` — `next-auth.d.ts` (session/JWT augmentation), `vanta.d.ts`.
- `generated/prisma/` — generated Prisma client output (do not hand-edit).

**Key modules** (`src/lib/`):

| Module | Responsibility |
|---|---|
| `prisma.ts` | Singleton client using `@prisma/adapter-pg` (node-postgres), `connectionString` from `DATABASE_URL` |
| `auth.ts` / `session.ts` / `guards.ts` | NextAuth config, current-user resolution, action/page guards |
| `admin-secret.ts` | Constant-time `ADMIN_SECRET` check; now called only inside `admin-session.ts` to validate the secret POSTed at `/admin/login` |
| `admin-session.ts` | Cookie-based admin session: `startAdminSession` (validate secret → set signed HttpOnly cookie), `hasAdminSession` (cookie check used by every `/admin/*` route/action + logs export), `endAdminSession` (logout). Replaces the old `?secret=` query-param gate |
| `catalog-provisioning.ts` | The seven default catalog lists + `provisionCompanyCatalogs(client, companyId)` — idempotent per-company provisioning of expense items / apartment types / facades / currencies / apartment features / **site features** / **store features** (`DEFAULT_SITE_FEATURES` and `DEFAULT_STORE_FEATURES` = `{name, nameRu, nameEn}` entries, seeded WITH Russian + English translations; `provisionOne` accepts optional `nameRu`/`nameEn`, set ONLY on first insert — existing companies' rows are never backfilled, their translations are filled by hand in /admin). **Single source** reused by `prisma/seed.ts`, the admin company-creation path (`createCompanyAction`), and the `scripts/provision-company-catalogs.ts` backfill, so new companies never land with empty dropdowns |
| `with-current.ts` | `withCurrent(options, current)` — injects a stored/selected value into a catalog dropdown list when it's not in the active set (deactivated item), so controlled `<Select>`s never lose a value. Used by the Daire Kartı Tip/Cephe, currency, and masraf-kalemi dropdowns |
| `rate-limit.ts` | In-memory sliding-window limiter (login throttle; single-instance only) |
| `format.ts` | `formatEUR` — Turkish `tr-TR` thousands format, `€ 460.000` style |
| `labels.ts` | Turkish enum-label maps (roles, statuses, payment methods, notification events, audit actions/entities) |
| `installment-status.ts` | **FIFO tahsilat dağıtımı — tek kaynak.** `computeInstallmentAllocations(installments, totalCollected)` → her taksit için `{ status, paidAmount, remaining }` + `totalOverpayment` (planın tamamını aşan tahsilat; plan yoksa tüm tahsilat = fazla ödeme). Collections taksite bağlı değil, o yüzden toplam tahsilat en eski taksitten başlayarak **(dueDate, installmentNo)** sırayla şelale-dağıtılır (compute-on-read: ekleme/düzenleme/silme sonraki okumada otomatik yansır). **Kısmi ödeme destekli 5-durumlu taksonomi:** ODENDI / KISMI_ODENDI / KISMI_ODENDI_GECIKMIS / GECIKMIS / BEKLIYOR (`INSTALLMENT_STATUS_LABELS`); `isOverdueStatus` = GECIKMIS ∪ KISMI_ODENDI_GECIKMIS. `INSTALLMENT_EPSILON` (0,01) kuruş gürültüsünü sıfırlar. `computeInstallmentStatuses` = geriye-dönük status-only sarmalayıcı. **Vadesi geçen tutar artık KALAN bakiye üzerinden** (kısmen ödenmiş gecikmiş taksit yalnız kalanı kadar sayılır) — raporlar/dashboard/WhatsApp/PDF hepsi bu fonksiyonu tüketir |
| `tcmb.ts` | Fetches/parses TCMB forex XML for TRY/USD/GBP/RUB → EUR (walks back up to 7 days over weekends/holidays) |
| `audit-log.ts` | `createAuditLog` (never throws), `getSaleAuditLabel`, `toAuditJson` (Decimal→number, Date→ISO) |
| `audit-log-display.ts` / `audit-log-filters.ts` | Human-readable audit rendering + filter parsing for the log viewers |
| `whatsapp-ai.ts` | The WhatsApp finance assistant: Anthropic `toolRunner` + ~11 read-only DB query tools |
| `whatsapp-notify.ts` | Outbound event notifications via Twilio (never throws; respects `NotificationSetting`) |
| `whatsapp-welcome.ts` | One-off welcome message to a newly authorized number |
| `notification-templates.ts` | Turkish WhatsApp message bodies for the 4 notification events |
| `passive-user.ts` | "Pasif" user convention (`@pasif.fora.local` placeholder emails) — see below |
| `storage/` | Cloudflare R2 (S3-compatible) file storage: `uploadFile`, `getPresignedDownloadUrl`, `deleteFile` (`index.ts`), the R2 `S3Client` singleton (`r2-client.ts`), and content-signature upload validation (`validation.ts`) — see "File Storage" below |
| `excel/` | `export-workbook`, `sale-import-columns`, `sanitize-cell` (formula-injection guard) |
| `pdf/` | `@react-pdf/renderer` documents: `sozlesme-fisi-document` (the contract-level Müşteri Fişi — the only one, since the per-sale `musteri-fisi-document` was deleted in Faz 5b; also owns the shared `LogoImage` type via `acente-fisi-document`), `acente-fisi-document` (per-agent commission statement, landscape A4, same navy/gold family + Firma/Acente signature boxes; exports the shared `LogoImage` type), `daireler-document`, `emlakcilar-document`, shared `fonts`. **Report PDF export (R6-B — shared infra):** `report-pdf-model.ts` (server-import-free block model: `ReportPdfModel` = `{title, subtitle?, sections[]}`, each `ReportPdfSection` = optional `heading`/`description`/`kpis`/`chart`/`table`/`note`; `REPORT_PDF_LIMITS` size caps) + `report-pdf-document.tsx` (`ReportPdfDocument({model, company})` — A4, fixed navy/gold header+footer with `Sayfa X / Y`, one section per page via `break`, flex-width `TableView` with zebra/gold-total rows, aspect-preserved chart image). Rendered server-side by `POST /api/raporlar/export-pdf` (`route.ts`: `getCurrentUser` auth, `validateModel` caps + `data:image/png;base64,` chart check, company name/logo fetch, `registerPdfFonts`, `renderToBuffer`). The CLIENT half lives under `app/(app)/raporlar/`: `chart-to-png.ts` (recharts `svg.recharts-surface` → serialize → 2× canvas → PNG data URL; charts are fixed-hex so serialization is safe), `use-report-pdf-export.ts` (`useReportPdfExport` — builds the model from already-filtered data + captured PNGs, POSTs, downloads via `downloadBlob`), `export-buttons.tsx` (`ExportButtons` — shared Excel+PDF toolbar). Model is assembled CLIENT-side from the tab's on-screen (filtered + paginated) data so the PDF matches what the user sees; Excel stays full-dataset. **Pie/donut charts are NOT rasterized** — they're rendered NATIVELY as vector graphics by `ReportPdfDocument` (`@react-pdf` `Svg/Path/Line/Text/Circle`, `PieView`) from a structured `section.pie` (`ReportPdfPie`) payload, because pie slice-outside labels don't survive the client SVG→PNG capture; bar/line charts still go through `chart` PNG. Pie colors use the on-screen `PIE_PALETTE`. **Wired for Satış Raporları only (reference); R6-C rolls it out to the other 4 report pages.** |
| `reports/sales-for-reports.ts` | **Report data loader — TEK KAYNAK (multi-currency Faz 2 commit 7).** `loadSalesForReports(companyId, where = {status: "AKTIF"})` → `SaleForReports[]` (the type lives here; `raporlar/aggregations.ts` re-exports it). Replaced the three copy-pasted loaders (`get-report-sales.ts`, dashboard `app/(app)/page.tsx`, `whatsapp-ai.ts`); also feeds `agent-commissions.ts` and the Acente Fişi route. **EUR conversion happens ONLY here** — `aggregations.ts` only sums EUR fields, never raw contract-currency amounts. Per sale: `currency`, `eurRate` (locked contract rate); price fields `…Eur` at the contract rate (`salePriceEur` via `contractEurShares` → daire shares add up to the contract EUR total to the cent; weight = ALL daires incl. cancelled); `installments[].amount` + `collectedContract` in the CONTRACT currency (FIFO/overdue/expected run there, then `toEur`); `collectedEur` = realized EUR (Σ `amountEur`, collection-day rate) → shown as "Tahsil Edilen"; `collectedAtContractRateEur`; `fxDiffEur` = realized − at-contract-rate (**Kur Farkı**); `remainingEur` = `salePriceEur − collectedAtContractRateEur`. Identity to the cent: **Satış = Tahsil Edilen − Kur Farkı + Kalan** (per sale, per row, in totals). Commission mirrors it: `commissionPaidEur` (realized), `commissionRemainingEur`, `commissionFxDiffEur`. Tahsilat % = at-contract-rate / salePriceEur (fx-neutral). UI: Genel Bakış "Tahsil Edilen" card shows a green/red "Kur Farkı" line + the Karar 7 footnote ("Kalan tutarlar sözleşme kuruyla EUR'ya çevrilir."); Tahsilat & Alacak and Acente & Komisyon reports have a "Kur Farkı" column (screen/PDF/Excel). Reconciliation (read-only): `npm run reconcile:reports` — independent SQL = Genel Bakış totals = report-row sums, to the cent |
| `agent-commissions.ts` | `getAgentSalesWithCommission(agentId, companyId)` — an agent's **AKTIF + `ACENTE_ILE`** sales, now built from `loadSalesForReports` (EUR: price/commission at the contract rate, paid = realized EUR, remaining at the contract rate, `commissionFxDiffEur`). Shared by the Acente Kartı "Satışlar ve Komisyonlar" table and the `raporlar/emlakcilar/[agentId]` drill-down |
| `contract/pricing.ts` | **Fiyat/indirim/komisyon modeli — TEK KAYNAK** (saf, DB'siz; `npm run test:pricing`). Saklanan KAYNAK alanlar: Liste Fiyatı (Brüt), Liste Fiyatı (Net), Satış Fiyatı, Komisyon Tutarı. Türetilenler ASLA kolon değildir, her okuma-sitesi buradan hesaplar: `calcListPriceNet` (Brüt × `LISTE_NET_ORANI` = 0,85 — komisyon oranından bağımsız sabit), `calcBasePrice` (Satış − Komisyon), `calcGrossDiscount` ({tutar: Brüt − Satış, oran: /Brüt}), `calcNetDiscount` ({tutar: Net − Baz, oran: /Net} — Brüt ile AYNI yön: liste − gerçekleşen; Faz 2 spesifikasyonundaki "Baz − Net" ters yöndeydi, kullanıcı onayıyla düzeltildi 2026-09-26), `calcCommissionRate` (Komisyon / Satış, bilgi amaçlı), `derivePricing` (hepsi), `aggregatePricing` (çok satış: kaynakları toplar, oranları TOPLAMLARDAN hesaplar — **satış başına oran ortalaması YASAK**), `resolveListPriceNet` (manuel değilse sunucu Net'i yeniden hesaplar), `nextListPrices` (form: Brüt değişince Net yalnız manuel değilse izler), `toPricingSource` (okuma kapısı: komisyon yalnız `ACENTE_ILE`'de sayılır — gizli komisyon Baz/Net İndirim üzerinden sızmaz). Tutarlar kuruşa yuvarlı (`roundEur`), oranlar yuvarlanmaz; indirim negatif olabilir (kırpılmaz); payda 0 → oran 0. Kullananlar: sihirbaz (`sale-pricing-fields.tsx`), Satış Kartı Fiyat Özeti, Sözleşme Kartı D2, Daire Kartı, dashboard kartları, Satış Ekibi raporu, Satışlar Excel dışa aktarma, Acente Fişi, içe aktarma |
| `contract/plan.ts` | **v2** pure, DB-free financial planner (`planContract`) for the Sözleşme creation/edit flow: rounds the per-daire MANUAL sale price / commission to cents (commission forced to 0 unless ACENTE_ILE; or the negotiated-total `CONTRACT_DISTRIBUTED` split) and resolves the stored Liste Fiyatı (Net) (auto Brüt × 0,85 unless manual) + either per-Sale installment rows (DAIRE_BAZLI) or the single shared contract-level schedule (**ORTAK**, no longer split). **`distributeByPriceRatio` is used ONLY for the negotiated-commission split** (never for installments). Buyers are NOT part of the plan (they're contract-level). Deterministic + unit-testable; also drives the form's live price display. No "use server" |
| `customer-sales-where.ts` | **v2/Faz 3** `customerIsBuyer(customerId)` → a Sale-where fragment `{ contract: { customers: { some: { customerId } } } }` matching every sale a customer is a buyer on (via the uniform `ContractCustomer` list). The legacy `Sale.customerId` OR-branch was removed with the column drop. Used everywhere "this customer's sales/contracts" is meant (Müşteri Kartı, Toplu Sözleşme, arama, WhatsApp lookup) |
| `contract/ortak-report-distribution.ts` | **Reporting R1 — ORTAK dağıtımı (saf, DB'siz, ASLA kalıcı değil).** `distributeOrtakContract(sales, sharedInstallments, sharedCollections, contractNumber)` — ORTAK sözleşmenin sözleşme-seviyesi (saleId NULL) taksit/tahsilatını dairelere satış-fiyatı oranıyla **kuruş-tam** (`distributeByPriceRatio`) dağıtır: `totalCollected` daire başına pay + her paylaşımlı taksit satırı daire başına bölünür (vade korunur → FIFO/overdue per-sale çalışır). **İstisna:** ham tahsilat OLAYLARI bölünmez — bir ORTAK tahsilat, temsilci daireye (en düşük daire no) tam tutar+tarihle bağlanıp `ortak:{unitNosLabel, contractNumber}` ile etiketlenir (Gerçekleşen Tahsilat listesinde tek "Dxx, Dyy (Ortak)" satırı) **Çoklu para birimi (commit 6):** dağıtılan `totalCollected` borçtan düşen `contractAmount`'tan (sözleşme para birimi) hesaplanır; ham olaylar gerçek `amountEur` taşır. `ortakShares(contractSales, total)` — sözleşme-seviyesi bir tutarın daire paylarını sözleşmenin TÜM daireleri ağırlığıyla (filtreden bağımsız) kuruş-tam verir; Satış Sözleşmeleri listesi (`sale-filters.ts`) ve Daire Kartı ORTAK tahsilatı bununla gösterir (önceden daire satırı boş olduğu için %0 görünüyordu) |
| `contract/ortak-report-ledgers.ts` | `buildOrtakLedgers(companyId, sales)` — verilen satışların ORTAK sözleşmeleri için sözleşme-seviyesi taksit/tahsilatı çeker ve `distributeOrtakContract` ile daire başına dağıtır; `saleId → ledger` map döner. **Her `SaleForReports` üreticisinin ortak kaynağı** (rapor yükleyicisi, dashboard yükleyicisi, WhatsApp botu) — ORTAK sözleşmeler tahsilat/kalan/overdue/beklenen/gerçekleşen figürlerinde her yerde aynı şekilde yansısın diye. Yalnız görüntü/agregasyon; hiçbir şey kalıcı yazılmaz |
| `contract/sync-customers.ts` | **v2** plain (non-action) `ContractCustomer` (buyer-list) management helpers shared by both server-action files (a `tx`-taking fn can't be a Server Action). `replaceContractBuyers(tx, contractId, buyers)` swaps the whole contract buyer list; `reconcileContractPrimaryBuyer(tx, contractId, newPrimaryId)` updates the sortOrder-0 (primary) slot from the single-sale edit form. **Faz 3:** the deprecated `Sale.customerId` bridge (`syncSaleCustomerIds`) was removed along with the column — these helpers now manage ONLY `ContractCustomer` (no Sale mirror) |
| `contract/buyer-names.ts` | **v2/Faz 3** dependency-free buyer-name helpers (no docx deps) shared by every read-site: `formatBuyerNameList(names)` (Turkish join — re-exported by `fill.ts`), `saleBuyerNames(sale)` / `saleBuyerDisplayName(sale)` (resolve a sale's buyers from its `Contract.customers`), and `SALE_BUYERS_SELECT` (the Prisma include fragment). No `Sale.customer` fallback (the column is gone; every sale is contract-wrapped) |
| `contract/fill.ts` | Phase-2 contract fill engine (pizzip + docxtemplater). `buildContractTemplateData(sale)` maps a Sale's linked records onto the agreed tag vocabulary ({alici_ad_soyad}, loops {#taksitler}/{#masraflar}/{#esyalar}/{#site_ozellikleri}, …); `collectMissingContractFields(sale)` returns the non-blocking missing-field warning list; `fillContractTemplate(bytes, data)` renders the .docx (`nullGetter` → "" so unknown tags never throw). **Buyers (v2/Faz 2 — DONE):** both the singular `{alici_ad_soyad}` and the `{#alicilar}` loop are sourced from the contract's **uniform buyer list** (`Contract.customers`, ordered by `sortOrder`) — the removed `SaleCustomer` is gone. The exported helper **`formatBuyerNameList(names)`** joins names Turkish-style for the singular tag (1→"Ad Soyad", 2→"Ad Soyad ve Ad Soyad", 3+→"A, B ve C"); the other `alici_*` detail tags (uyruk/pasaport/anne/baba/…) stay the sortOrder-0 buyer (`sale.customer`) since they can't be joined. **v2 templates: `{#alicilar}` rows now carry FULL per-buyer detail** — `{ad_soyad}`/`{ulke}`/`{pasaport_no}`/`{anne_adi}`/`{baba_adi}`/`{adres}`/`{telefon}`/`{email}` (un-prefixed); the whole ALICI block repeats per buyer, and the **singular `{alici_*}` tags were removed from the v2 templates**. For backward-compat with pre-v2 templates still in R2, each row ALSO emits `{alici_ad_soyad}` + `{pay_yuzdesi}` (from `ContractCustomer.ownershipPercent`, even-split when unset) and the joined singular `{alici_ad_soyad}` is still set at the top level. **No primary-buyer fallback** — the generate actions guard on an empty buyer list and return an error instead of silently falling back. TOPLU emits a **top-level** `{#alicilar}` = the distinct buyer UNION across all bundled daireler (dedup by `customerId`), **each row with FULL per-buyer detail** (v2). The per-daire `{#alicilar}` was removed from the v2 TOPLU template (the buyer list is contract-uniform), though the builder still emits it per daire for backward-compat. The generate/bundled Sale includes select `contract.customers` (customerId/sortOrder/ownershipPercent/customer.name). The Acente block only opens when `salesChannel === "ACENTE_ILE"`; `{acente_adi}` = `Agent.firmName?.trim() \|\| Agent.name`, and **`{acente_yetkili}` = `Agent.name` (the Acente's "Sahibi")** — NOT `Sale.agencyRepName`, which stays a field but no longer feeds the contract. Also emits **`acente_var`** (boolean, = `salesChannel === "ACENTE_ILE"`) so a template can wrap its whole Emlakçı block in `{#acente_var}…{/acente_var}` and hide it entirely for direct sales (same pattern as `{#kat_plani_var}`) — **v2: `{#acente_var}` now also wraps the İMZA 9.1/9.2 clauses (which contain `{acente_adi}`) in BOTH templates, so a direct sale hides the EMLAKÇI info table AND 9.1/9.2 entirely** — and a top-level **`{masraf_kim_oder}`** = `Sale.masrafKimOder` label (sale-level general-expense payer; distinct from the per-line `{masraf_kim_oder}` INSIDE `{#masraflar}`, which stays the `SaleExpenseItem.payer` — loop scope shadows the top-level one, no collision). Pure/no-"use server" — shared by the Satış Kartı page + the `generateContract` action. **Multi-apartment (TOPLU):** `buildBundledContractTemplateData(customer, sales[], nameRu?, imagePlanIds?, agentChoice?)` builds top-level singular `alici_*`/`firma_*` once + a `{#daireler}` array by reusing `buildContractTemplateData` per sale (each daire carries its own nested `{#taksitler}`/`{#masraflar}`/`{#esyalar}`/`{#site_ozellikleri}`/`{#dukkan_ozellikleri}` + `masraf_kim_oder`/`masraf_kim_oder_ru`/`gecikme_ceza_tutari`), plus `daire_adedi`/`toplam_satis_fiyati`/`daire_sira`. **v2 CHANGE 3 — ORTAK vs DAIRE_BAZLI:** the bundled builder emits top-level `ortak_mi`/`daire_bazli_mi` (mutually exclusive booleans), `daire_fiyatlari` (`{daire_no}:{fiyat}` per daire), and a top-level `taksitler` = the **contract-level ORTAK shared plan** (`Installment.contractId` set, `saleId` null). `ortak_mi` is true ONLY when the whole bundle is ONE contract whose `paymentEntryMode==='ORTAK'`; a multi-contract Müşteri-Kartı bundle is always `daire_bazli_mi`. The TOPLU template wraps per-daire `{satis_fiyati}`+`{#taksitler}` in `{#daire_bazli_mi}` (hidden in ORTAK mode) and the price-list + shared plan in `{#ortak_mi}`. The bundled include (`CONTRACT_SALE_INCLUDE`, `musteriler/actions.ts`) now also selects `contract.paymentEntryMode` + `contract.installments`. **Emlakçı/Acente is TOP-LEVEL for TOPLU** (matching the single-sale layout — the per-daire `acente_*`/`acente_var` keys are STRIPPED from each `{#daireler}` item; a stale template that still references them inside the loop falls back to the top-level scope via docxtemplater, so it just shows the one resolved agent per daire). `resolveBundledAgent(sales, choice)` resolves the single top-level agent by **`agentId` identity** (not display name): all sales share the same agent → `acente_var` true with that agent's data; all have no agent → `acente_var` false (hidden), same as single-sale direct; agents **differ/some-missing** → the Müşteri Kartı dialog shows a non-blocking warning + two choices fed back as `agentChoice`: `"first"` (earliest-contractDate sale-with-an-agent's data) or `"empty"` (`acente_var` stays **true but fields blank** — block shown for manual fill-in). `acenteFields(agent)` maps an agent→tags; the single-sale `buildContractTemplateData` is unchanged. **`firma_yetkili` = `Sale.companyAuthority.name` (the "Firma Yetkilisi", chosen from the company's Firma Yetkilileri pool — NOT the Satış Temsilcisi (contract-level İlk/Güncel), which is not wired to any tag). Top-level `firma_yetkili` is emitted** (hoisted from the first/earliest-contractDate sale's Firma Yetkilisi) — previously it was only per-daire, so a top-level `{firma_yetkili}` in a TOPLU template rendered empty (fixed); `collectBundledMissingContractFields(sales)` aggregates per-daire warnings. Consumed by the Müşteri Kartı `generateBundledContract` action. Tag reference: `docs/sozlesme-sablonu-etiketleri.md`. `fillContractTemplate` is data-shape agnostic — nested loops work on the MIT docxtemplater core (`paragraphLoop: true`), no paid module. **`{#esyalar}` rows emit `{esya_adi_ru}`, `{#site_ozellikleri}` and `{#dukkan_ozellikleri}` rows emit `{ozellik_adi_ru}`** (optional Russian names): both builders take an optional `NameRuMaps` options object `{ featureNameRu?, siteFeatureNameRu?, storeFeatureNameRu? }` (blank when unset — never breaks rendering), fetched by the generate actions via `src/lib/contract/feature-name-ru.ts` (`getFeatureNameRuMap` / `getSiteFeatureNameRuMap` / `getStoreFeatureNameRuMap`). **`{#dukkan_ozellikleri}`** is a project-level loop (from `Project.storeFeatures`, mirroring `{#site_ozellikleri}` exactly — per-daire in TOPLU) that replaces the sample template's former hardcoded "8.2 DÜKKAN ÖZELLİKLERİ" static text. Also a top-level **`{masraf_kim_oder_ru}`** (+ a per-line one inside `{#masraflar}`) = the Russian word for the payer (ALICI→Покупатель, SATICI→Продавец) via the static `EXPENSE_PAYER_RU_LABELS` map in `labels.ts` (NOT a DB catalog — ExpensePayer is a fixed enum); empty when unset. **Floor-plan image embedding** (`{%kat_plani}`): `fillContractTemplate` always attaches `docxtemplater-image-module-free` (MIT); the generate actions call `src/lib/contract/floor-plan.ts` (`buildFloorPlanImages`) which fetches each `Apartment.planKey` from R2, **embeds only PNG/JPG** (magic-byte checked), **downscaled + re-encoded via `sharp` to the fit-to-page pixel size** (A4 printable, aspect-preserving, centered, no crop) so a large plan can't bloat the generated `.docx` past the 10 MB R2 limit; **PDF plans → a non-blocking warning** (not embedded). Builders stay pure — they set `kat_plani_var`/`kat_planlari` from the embeddable-ids set; single-sale uses `{#kat_plani_var}{%kat_plani}{/kat_plani_var}`, bundled a separate final `{#kat_planlari}` loop (after `{/daireler}`). Missing plan (current norm — 0/388) → omitted, no warning. **Company bank accounts** (`{#firma_banka_hesaplari}` → `{banka_adi}`/`{sube_adi}`/`{swift_kodu}`/`{hesap_adi}`/`{iban}`/`{banka_adres}`/`{para_birimi}` — 6 separated fields; `{banka_adi}` falls back to the deprecated `bankNameBranch` for the one pre-split row): a top-level (company-level, same for every apartment) loop from the sale's company `CompanyBankAccount` rows — included in both builders (bundled hoists it from the first daire), empty array when the company has none. ⚠️ The old single `{banka_adi_sube}` tag was replaced — `.docx` templates must be updated |
| `sale-filters.ts` / `sale-filter-options.ts` | Sales-list filtering logic + option derivation. `buildSalesWhere`/`fetchFilteredSales` also select the `agent` name for the list's **Acente** column and filter `contractDate` inclusively via `date-range.ts` |
| `date-range.ts` | Timezone-correct date-range filtering. Values like Sözleşme Tarihi are stored as the instant of **local midnight**, so `toISOString().slice(0,10)` shifts the day back for +offset zones and a bare `new Date(dateStr)` `lte` lands on start-of-day. Client helpers `toRangeStartParam`/`toRangeEndParam` emit the true local start/end-of-day ISO instants; server helpers `parseRangeStart`/`parseRangeEnd` parse them (a bare `YYYY-MM-DD` still expands to a full inclusive UTC day). `toLocalDateParam` = local `YYYY-MM-DD` (no UTC shift) for date-only consumers (Log Kayıtları). Used by the Satışlar filter + the WhatsApp bot sales tool |
| `motion.ts` | Shared framer-motion tokens/variants |

**WhatsApp AI assistant** (`src/lib/whatsapp-ai.ts` + `src/app/api/whatsapp/route.ts`):
Incoming Twilio webhooks are verified via `X-Twilio-Signature` (`twilio.validateRequest` against a
URL reconstructed from `NEXTAUTH_URL`, not `req.url`). The sender's phone is resolved to a company
via the `WhatsAppAuthorization` table; if that table is empty the bot falls back to legacy
single-tenant mode gated by the `WHATSAPP_AUTHORIZED_NUMBERS` env var. Answers are produced with
`anthropic.beta.messages.toolRunner` (model `claude-sonnet-5`) over a set of **read-only** query
tools (sales/collection/project summaries, installment schedule, overdue & top customers, apartment
availability, sales forecast, historical YoY comparison, and — **only for FINANS/YONETICI numbers**
— agent commission summary). The commission tool is withheld from unmapped/legacy (`role: null`)
numbers. All tool functions reuse `raporlar/aggregations.ts`.

**WhatsApp notifications** (`src/lib/whatsapp-notify.ts`): sale/collection/cancellation/commission
events fan out to a company's authorized FINANS/YONETICI numbers via Twilio, gated by per-company
`NotificationSetting` rows (missing row = enabled). Like audit logging, this **never throws** — a
messaging failure must never break the business action that triggered it, and missing Twilio env
config is a silent no-op. (There is currently temporary `[whatsapp-notify]` debug tracing in this
module marked for removal.)

**Audit logging** (`src/lib/audit-log.ts`): most mutating actions (and login/logout) call
`createAuditLog`, which writes one `AuditLog` row and **swallows all errors** (logs to stderr) so
logging can never break the action. `companyId`/`userId` are nullable (failed logins and admin-panel
actions have no resolvable session). `entityType`/`entityId` are a loose polymorphic reference (not a
real FK). Never put secrets (e.g. `passwordHash`) into `oldValues`/`newValues`.

**File Storage** (`src/lib/storage/`): file uploads (PDF/PNG/JPG) for the card system are stored in
**Cloudflare R2** (S3-compatible), talked to via `@aws-sdk/client-s3`.
The `S3Client` is a dev-cached singleton (`r2-client.ts`, `region: "auto"`, endpoint from
`R2_ENDPOINT` or derived from `R2_ACCOUNT_ID`); config is read from `R2_*` env vars and the
getters **throw if any are missing**. The public API (`index.ts`):
- `uploadFile({ bytes, declaredType?, keyPrefix?, constraints? })` → validates then `PutObject`,
  returns the stored **object key** (callers persist the key, never a public URL). `constraints`
  (`{ maxBytes?, allowedTypes? }`) tightens the default limits per field without forking logic.
- `getPresignedDownloadUrl(key, expiresInSeconds = 3600)` → short-lived presigned GET URL. **The
  bucket stays private** — access is always via time-limited presigned URLs, never public links.
- `getFileBytes(key)` → `GetObject` returning the raw bytes (server-side use, e.g. re-reading a
  stored `.docx` template to fill it in `generateContract`).
- `deleteFile(key)` → `DeleteObject`.

Uploads are validated in `validation.ts` by **content signature (magic bytes), not the
client-declared MIME type** (mirroring the logo/`.xlsx` checks elsewhere): default max **10 MB**,
default accepted types (`DEFAULT_ALLOWED_TYPES`) are `application/pdf` / `image/png` / `image/jpeg`;
a declared type that contradicts the real signature is rejected. `validateUploadFile(bytes,
declaredType?, constraints?)` accepts optional per-call overrides — the **Müşteri Kartı photo** uses
the tighter `MAX_PHOTO_SIZE_BYTES` (3 MB) + `IMAGE_ONLY_TYPES` (PNG/JPG), while the passport PDF uses
the defaults. **Word `.docx`** (an OOXML/ZIP file, magic bytes `PK\x03\x04`) is supported too but is
**opt-in only** — it is NOT in `DEFAULT_ALLOWED_TYPES`, so existing photo/PDF fields keep rejecting
it; a caller opts in via `DOCX_ONLY_TYPES` + `MAX_DOCX_SIZE_BYTES` (both exported from
`validation.ts`). Because the ZIP magic byte alone can't distinguish `.docx` from other zips, the
contract-template action pairs it with a structural check (the archive must contain
`word/document.xml`, via pizzip) before trusting the file. **Wired in Step 2 (Müşteri Kartı):** customer photo (`Customer.photoKey`) and passport PDF
(`Customer.passportPdfKey`) uploads go through this (`tanimlar/musteriler/[id]`). **Wired in Step 4
(Daire Kartı):** the apartment plan (`Apartment.planKey`, "Daire planı", default 10 MB pdf/png/jpg)
goes through this too — REQUIRED on single-add create (uploaded before the row is created, with a
best-effort rollback of the object if the create fails), replaceable from `tanimlar/daireler/[id]`,
and exempt on bulk-add and edit. **Wired in Step 6 (Acente Kartı):** the agency signature circular
(`Agent.signatureCircularKey`, "İmza sirküleri", optional, default 10 MB pdf/png/jpg) uploads/replaces
/removes through this from `tanimlar/emlakcilar/[id]`. **Wired in the contract infra phase (Firma
Kartı):** the company contract template (`ContractTemplate.fileKey`, Word `.docx` only, 10 MB) uploads
through this from `tanimlar/firma-ayarlari` — replacing deactivates the previous active row but keeps
the old R2 objects. **Wired in Phase 2 (contract generation):** each filled contract
(`GeneratedContract.fileKey`, Word `.docx`) is uploaded here by the `generateContract` action and
re-read via `getFileBytes` (the source template) — see the Satış Kartı "Sözleşme Geçmişi". **Wired for the
İmzalı Sözleşme** (`SignedContractUpload.fileKey`, Sözleşme Kartı): **PDF only** via the opt-in
`PDF_ONLY_TYPES` (exported from `validation.ts`; images are rejected — scans must be PDF), default 10 MB,
append-only (each upload a new row + object). The
existing base64 logo storage (`Company.logoUrl` data URI) is deliberately **not** migrated.

**Domain/pricing model** (fiyat/indirim/komisyon — single source `src/lib/contract/pricing.ts`):
**Satış Fiyatı and Komisyon Tutarı are MANUAL inputs**; nothing about them is computed from the list
price anymore (the old `list − company_discount − agent_commission_discount` and `list × 15%` formulas,
`companyDiscountEur`/`agentCommissionDiscountEur`/`commissionRate`/`basePriceEur` columns and the
"Komisyon İndirimi" concept were REMOVED — migration `20260926120000_sale_pricing_model`). Wizard order
(one shared component `satislar/sale-pricing-fields.tsx`, used by the Sözleşme wizard daire card, the
"Daire Ekle" form and the single-sale edit form): **Liste Fiyatı (Brüt)** (from the Daire Kartı; hand
edit → `listPriceGrossManual` + yellow warning, "Daire Kartı fiyatına dön" resets) → **Liste Fiyatı
(Net)** (auto `Brüt × 0,85` and re-derived on every Brüt change until hand-edited → `listPriceNetManual`,
permanent until "Otomatiğe dön"; the server recomputes Net whenever the flag is false) → **Satış
Fiyatı** (manual, > 0) → **Komisyon Tutarı** (manual, ≥ 0; only ACENTE_ILE may be > 0 — direct
channels are locked to 0 in UI, zod, and `planContract`) → read-only **Baz Fiyat** (Satış − Komisyon),
**Brüt İndirim** (Brüt − Satış, oran /Brüt) and **Net İndirim** (Liste (Net) − Baz, oran /Net — both discounts are "list − realized", so a Baz above the net list gives a NEGATIVE Net İndirim). Negative
discounts (sale above list) are normal — no warning/clamp. Multi-sale totals (Sözleşme Kartı "Genel
Toplam", dashboard) use `aggregatePricing`: ratio = Σ tutar / Σ ilgili liste fiyatı, NEVER an average
of per-sale ratios. The **Müşteri Fişi PDF shows ONLY Satış Fiyatı** (no list prices, Baz, discounts or
commission). No contract `.docx` tag exists for any of these (only `{satis_fiyati}`/`{fiyat}`/
`{toplam_satis_fiyati}`). Extra works (`extra_works_amount`) are tracked and collected entirely separately
from the main sale/installments. Collections support multi-currency input (EUR/TRY/USD/GBP/RUB)
with either a TCMB-sourced or manually entered exchange rate, converted to a EUR-equivalent for
storage.

**Exchange-rate convention (important — display/input vs. storage differ).** `Collection.exchangeRate`
is stored in the **foreign→EUR** direction (e.g. `0,0284` for TRY), and `amountEur = originalAmount ×
exchangeRate` (`getTcmbEurRate` in `tcmb.ts` likewise returns "how many EUR one unit of the foreign
currency is worth"). **This stored value and formula must never change.** But users read/enter FX in
the **market convention** "1 EUR = X foreign" (`35,20` TRY), which is the RECIPROCAL — so the app
converts **only at the display/input boundary**: read-only rate displays (Satış Kartı tahsilat table
`sale-financials.tsx`, audit log `audit-log-display.ts`) show `1 EUR = {1/exchangeRate} {currency}` via
`formatMarketRate` in `format.ts`.

**Payment entry (tahsilat / komisyon ödemesi / ek iş tahsilatı — one shared form + one resolver, multi-
currency Faz 2).** All three dialogs use `satislar/[id]/payment-form-fields.tsx` (`PaymentFormFields` +
`usePaymentForm`) and all five write actions (`createCollection`, `updateCollection`,
`createContractCollection`, `createCommissionPayment`, `createExtraWorksCollection`) call
`resolvePaymentForWrite` in `src/lib/payments.ts` → `resolvePaymentAmounts` (`src/lib/money`). The live
preview is the server action `previewPayment`, which runs the SAME resolver (shown = saved). There is no
manual RATE field any more: in **MANUEL** mode (payment currency ≠ contract currency) the user types the
**contract-currency equivalent** (`manualContractAmount`); `amountEur` is always original × that day's
TCMB rate. If TCMB is unreachable, the form opens a manual **EUR** field (`manualAmountEur`) and the record
is saved as MANUEL (for an EUR contract one field covers both). Currency options = the company's active
`CurrencyOption` catalog ∩ `TCMB_CURRENCY_CODES` (`getPaymentCurrencyOptions`; the contract currency and an
edited record's own currency are always kept); the old hard-coded `CURRENCY_OPTIONS` and the free-text
"Diğer" were removed and the server rejects other codes. Test: `npm run test:payments`.

**Contract currency + locked rate (`src/lib/contract-rate.ts`, test: `npm run test:contract-rate`).**
`createContract` writes `currency` + `eurRate` / `rateSource` / `rateDate` / `manualEurTotal` via
`resolveContractRate`: EUR → rate 1; MERKEZ_BANKASI → the TCMB bulletin of the contract date; MANUEL → the
user enters the EUR equivalent of the TOTAL Satış Fiyatı and the rate is derived (`deriveManualRate`, weight
= all daires). The rate is LOCKED: price edits / added daires keep it; only **"Kuru düzenle"**
(`updateContractRate`, Sözleşme Kartı, non-EUR + not cancelled, audit-logged) changes it — it affects only
unrealized amounts (payments keep their own rates). Shared UI: `satislar/contract-rate-fields.tsx` (wizard
"Sözleşme Kuru" section + `sozlesmeler/[id]/contract-rate-dialog.tsx`), preview = `previewContractRate`
(same resolver). `removeApartmentFromContract` copies currency + locked rate onto the split-off contract
(`copyContractRateFields`; without it the prices would silently become EUR). **Yellow warning rule**
(`isListPriceManual`, enforced client AND server in createContract / addApartmentToContract / updateSale):
`listPriceGrossManual` = edited by hand OR contract currency ≠ `Apartment.listPriceCurrency` — the number is
carried over unconverted and the EXISTING text "Liste Fiyatı'nı (Brüt) manuel değiştiriyorsunuz." shows.
**`CONTRACT_CURRENCY_SELECTION_ENABLED = true`** (`src/lib/money`, opened in Faz 2 commit 10): the wizard
(`contract-form.tsx`, step 1) renders **"Sözleşme Para Birimi"** (options = company `CurrencyOption` ∩ TCMB
via `getPaymentCurrencyOptions(companyId, ["EUR"])`, passed as `currencyOptions` by `/satislar/yeni` and
`getQuickSaleFormData`), and the Sözleşme Kartı shows **"Para birimini değiştir"**
(`sozlesmeler/[id]/contract-currency-dialog.tsx` → `getContractCurrencyChangeContext` /
`changeContractCurrency` in `contract-actions.ts`). Setting it back to `false` hides both and
`assertContractCurrencyAllowed` rejects non-EUR contracts server-side.
**Currency change** (`changeContractCurrency`): free with no payments; otherwise a red warning with per-type
counts + a required "Kayıtların silineceğini anladım" checkbox (also enforced server-side). ONE transaction
deletes ALL collections (per-daire + ORTAK contract-level), **ek iş tahsilatları** and komisyon payments,
then updates currency + locked rate (TCMB / manual, re-entered). Price amounts (sale, list, commission, ek
işler, masraf, taksit) keep the same numbers. Audit: CONTRACT UPDATE "para birimi değiştirildi" with old/new
currency+rate and flat metadata summaries (`deletedCollections`, `deletedExtraWorksCollections`,
`deletedCommissionPayments` + `…Items` lists). Disabled on a cancelled contract.
**Display/output layer (Faz 2 commit 8a–8c):** `components/ui/money.tsx` — `MoneyWithEur` (cards/fiş/list:
contract amount + muted "(€ …)"), `EurWithContract` (reports/Genel Bakış rows: EUR + muted contract amount),
`stacked` variant for narrow tables, `FxDiffMark`; PDF rows use `formatMoneyPairText`; report Excel gets
"Para Birimi" + "Sözleşme Para Birimi Tutarı" columns (`ExportSheet.numberColumns`). WhatsApp templates
(`notification-templates.ts`) show "120.000 USD (€ 105.483)"; the bot's row fields use EUR + (contract).
Audit: `toAuditJsonWithCurrency(row, contractCurrency)` adds a hidden `_currency` so `audit-log-display`
formats contract-currency money fields in that unit (`amountEur` label "EUR Karşılığı"; old logs without
`_currency` stay EUR). Word (`contract/fill.ts`): every money tag in the contract currency + `{para_birimi}`;
a TOPLU bundle of mixed-currency contracts never sums currencies (`{toplam_satis_fiyati}` = "€ 250.000 +
120.000 USD", top-level `{para_birimi}` = "EUR, USD"). EUR contracts render exactly as before everywhere.

**TCMB rate layer (`tcmb.ts` + pure `tcmb-core.ts`, test: `npm run test:tcmb`).** ForexBuying cross rates
(X→EUR = (X_TRY/X_unit) ÷ (EUR_TRY/EUR_unit)); **`<Unit>` is honored** (JPY is quoted per 100 — the
old code was 100× off). The calendar day is ALWAYS the **Europe/Istanbul** day (`istanbulDateKey`):
the DatePicker emits Turkish local midnight (= previous day 21:00 UTC), so `Date#getDate()` on a UTC
server picked the PREVIOUS day's bulletin — never use `getDate()`/`getFullYear()` for rate dates. Walks
back up to 7 days (weekend/holiday → TCMB 404), today → `today.xml` (before 15:30 it returns the
previous business day's bulletin; the bulletin date is read from the XML itself). Every fetched bulletin
is cached whole in `TcmbRate`; each fetch has a 5 s timeout, and a network error/timeout stops the walk
with `TcmbUnavailableError` (the caller then offers manual entry). `getTcmbEurRate` returns
`{ rate, bulletinDate }`; the bulletin date is stored as `rateDate`. The three collection write paths
share one resolver (`resolveCollectionRate` in `satislar/[id]/actions.ts`).

## Database (Prisma / PostgreSQL)

Enums: `Role` (YONETICI/FINANS/SATIS), `ApartmentStatus` (MUSAIT/SATILDI/REZERVE), `SaleStatus`
(AKTIF/IPTAL), `ExchangeRateType` (MERKEZ_BANKASI/MANUEL), `PaymentMethod` (BANKA/NAKIT),
`SalesChannel` (FIRMA_DIREKT/FIRMA_TEMSILCISI_DIREKT/ACENTE_ILE), `ExpensePayer` (ALICI/SATICI),
`ContractTemplateType` (TEKLI/TOPLU), `ContractLanguage` (TR/TR_RU/TR_EN — Sözleşme dili, see ContractTemplate), `SalesRepChangeAction` (ADDED/REMOVED — Güncel Satış Temsilcisi history),
`ContractPaymentEntryMode` (DAIRE_BAZLI/**ORTAK** — Sözleşme taksit/tahsilat modu, v2: DAIRE_BAZLI = per-Sale rows; ORTAK = one shared plan attached to the Contract, same-project only; permanently locked once any installment exists),
`CommissionSource` (MANUAL/CONTRACT_DISTRIBUTED — `Sale.commissionAmount`'ın hangi yazma yolundan geldiği, F0),
`NotificationEventType` (YENI_SATIS/TAHSILAT_EKLENDI/SATIS_IPTAL_EDILDI/KOMISYON_ODENDI),
`AuditAction` (CREATE/UPDATE/DELETE/LOGIN/LOGOUT/EXPORT/IMPORT/PDF_GENERATED/COLLECTION_ADDED/
COMMISSION_PAID/SALE_CANCELLED/LOGO_UPLOADED/USER_CREATED/USER_DEACTIVATED/PASSWORD_CHANGED/
WHATSAPP_NUMBER_ADDED/CONTRACT_GENERATED/CONTRACT_CANCELLED/SIGNED_CONTRACT_UPLOADED), `AuditEntityType` (SALE/CUSTOMER/APARTMENT/PROJECT/AGENT/
USER/COLLECTION/INSTALLMENT/COMMISSION/COMPANY/EXTRA_WORKS/EXPENSE_ITEM/APARTMENT_TYPE/FACADE/
CURRENCY/APARTMENT_FEATURE/SITE_FEATURE/STORE_FEATURE/CONTRACT_TEMPLATE/GENERATED_CONTRACT/CONTRACT).

| Model (table) | Key fields |
|---|---|
| `Company` (`companies`) | name (**Unvan** on the Firma Kartı), logoUrl (stored as a base64 **data URI**, not a filesystem path — Railway's FS is ephemeral) + **Firma Kartı** fields: address?, contactPhones? (Json — string array of İletişim No), contactEmails? (Json — string array of E-mail). `salesContacts`/`bankAccounts`/`contractTemplates` are the relations below |
| `CompanySalesContact` (`company_sales_contacts`) | companyId, userId — join table for a company's **Firma Yetkilileri** (relabeled from "Satış Yetkilileri"; many-to-many to `User`; selected from existing users, never free text). This is the **pool** the new-sale form's "Firma Yetkilisi" (`Sale.companyAuthorityId`) dropdown draws from — no longer purely informational. Unique [companyId, userId]; both FKs cascade-delete |
| `CompanyBankAccount` (`company_bank_accounts`) | companyId, currency (from `CurrencyOption` catalog, stored as string), **bankName?, branchName?, accountName?, bankAddress?** (the 6-field split: Banka Adı / Şube Adı / Hesap Adı / Banka Adresi), iban, swift?, sortOrder, **bankNameBranch? (DEPRECATED** — the old combined "Banka Adı – Şubesi"; made nullable + no longer written, kept only so the pre-existing row isn't lost). Repeatable **Banka hesabı** records added/removed via a modal (structured table, not JSON). IBAN/SWIFT normalised (uppercase, no spaces) in the action. **Firma Kartı uses its OWN `CompanyBankAccountDialog` + `companyBankAccountSchema`** (6 fields) — deliberately diverged from the shared `BankAccountDialog`/`bankAccountSchema`, which the Acente Kartı (`AgentBankAccount`) still uses unchanged. Feeds contract `{#firma_banka_hesaplari}` → `{banka_adi}`/`{sube_adi}`/`{swift_kodu}`/`{hesap_adi}`/`{iban}`/`{banka_adres}`/`{para_birimi}` |
| `User` (`users`) | companyId, name, email (unique), passwordHash, role, isActive |
| `Project` (`projects`) | companyId, name, description + **Proje Kartı** fields: province (İl), district (İlçe), neighborhood (Mahalle), ada?, parsel?, address?, landAreaM2? (Decimal), projectType? (free text), blockCount? (Int), plannedCompletionDate? (DateTime), completionPercent (Int, 0-100, manual), constructionStatus? (free text), siteFeatures? (Json — array of selected "Site özellikleri" NAMES, now sourced from the per-company `SiteFeatureOption` catalog; the Proje Kartı renders catalog-driven checkboxes with `withCurrent` tolerance for deactivated-but-selected values; `parseSiteFeatures` no longer restricts to a fixed list so admin-added names survive; feeds contract `{#site_ozellikleri}` → `{ozellik_adi}`/`{ozellik_adi_ru}`), storeFeatures? (Json — array of selected "Dükkan özellikleri" NAMES, mirrors siteFeatures exactly: sourced from the per-company `StoreFeatureOption` catalog, `parseStoreFeatures` with `withCurrent` tolerance, feeds contract `{#dukkan_ozellikleri}` → `{ozellik_adi}`/`{ozellik_adi_ru}`; NEW field, no legacy data). **Toplam daire adedi** and **Daire tipi kırılımı** are NOT stored — computed at render from linked Apartment rows (`_count.apartments` and a `groupBy(['type'])`) so they stay accurate as units are added |
| `Apartment` (`apartments`) | projectId, unitNo (unique per project), floor, type (from ApartmentTypeOption catalog, stored as string), orientation (**Cephe**, from FacadeOption catalog, stored as string), areaM2 (**Brüt m²**), status + **Daire Kartı** fields: netAreaM2? (**Net m²**), bathroomCount?, balconyCount?, listPrice? (Decimal, **Liste fiyatı** — manual, independent from any Sale), **listPriceCurrency (default "EUR" — the list price's own currency; never auto-converted, see "Çoklu para birimi kuralları")**, planKey? (R2 object key for the **Daire planı**). Ada/Parsel/Adres are NOT stored here — pulled live from the linked Project. `notes` is the relation to CustomerNote-style history (see next row) |
| `ApartmentNote` (`apartment_notes`) | apartmentId, content, createdAt, createdById? (FK→User, SetNull), createdByName (snapshot). **Append-only** — mirrors `CustomerNote` exactly: editing the note inserts a NEW row (never overwrites), so the current note is the most recent row and the full history stays queryable (Müşteri Kartı-style "Daire Not Tarihçesi" modal). Indexed on [apartmentId, createdAt] |
| `Customer` (`customers`) | companyId, name, nationality (**Ana uyruk**), phone, email, dateOfBirth?, motherName? (**Anne adı**), fatherName? (**Baba adı**), passportNo?, passportCountry?, address?, photoKey? (R2), passportPdfKey? (R2). The single `notes` scalar was **removed** — the customer note is now history-tracked in `CustomerNote` (see next row); `notes` is the relation to it |
| `CustomerNote` (`customer_notes`) | customerId, content, createdAt, createdById? (FK→User, SetNull), createdByName (snapshot). **Append-only** — editing the note inserts a NEW row (never overwrites), so the current note is the most recent row and the full history stays queryable (Müşteri Kartı "Müşteri Not Tarihçesi" modal). Indexed on [customerId, createdAt] |
| `Agent` (`agents`) | companyId, name (**Sahibi** on the Acente Kartı — UI label relabeled from "Ad Soyad"; also the contract `{acente_yetkili}` source and the `{acente_adi}` fallback), firmName (**Ünvan** on the Acente Kartı), phone (**Telefon**), email + **Acente Kartı** fields: taxNo?, signatureCircularKey? (R2 — **İmza sirküleri**), legalAddress? (**Yasal adres**, single), collectionAuthorizedPerson? (**Yetkili Personel** — UI label relabeled from "Komisyon / Tahsilat Yetkilisi"; free text; external agency staff — NOT a system User), commissionRateNote?. `notes`/`bankAccounts`/`officeAddresses` are the relations below. (The former `owner`/`authorizedPerson` columns were dropped — both were unused everywhere except the Acente Kartı form; migration `20260812083919_drop_agent_owner_authorized_person`) |
| `AgentNote` (`agent_notes`) | agentId, content, createdAt, createdById? (FK→User, SetNull), createdByName (snapshot). **Append-only** — mirrors `CustomerNote`/`ApartmentNote` (Acente Kartı "Acente Not Tarihçesi" modal). Indexed on [agentId, createdAt] |
| `AgentBankAccount` (`agent_bank_accounts`) | agentId, currency (from `CurrencyOption` catalog, stored as string), bankNameBranch, iban, swift?, sortOrder — mirrors `CompanyBankAccount` exactly (shared dialog/schema); IBAN/SWIFT normalised in the action |
| `AgentOfficeAddress` (`agent_office_addresses`) | agentId, label?, address, sortOrder — repeatable office/branch addresses, **separate** from the single `Agent.legalAddress`; added/removed individually |
| `Sale` (`sales`) | companyId, projectId, apartmentId, agentId?, (**no rep columns** — `salesRepId`/`salesManagerId` were DROPPED in Madde 3; Satış Temsilcileri live on the Contract: `ContractInitialSalesRep` / `ContractCurrentSalesRep`), **companyAuthorityId?** (FK→User, UI label **"Firma Yetkilisi"** — the company authority signing off on this sale, chosen ONLY from the company's `CompanySalesContact`/"Firma Yetkilileri" pool, not all users; required on the new/edit form; feeds contract `{firma_yetkili}`; distinct from salesManager), contractDate, listPriceGross (**Liste Fiyatı (Brüt)**), listPriceGrossManual, listPriceNet (**Liste Fiyatı (Net)**), listPriceNetManual, salePrice (**Satış Fiyatı**, manual), commissionAmount (**Komisyon Tutarı**, manual; 0 unless ACENTE_ILE) — Baz Fiyat / Brüt-Net İndirim / komisyon oranı are NOT columns (derived via `pricing.ts`, see "Domain/pricing model"), extraWorksAmount, notes?, status, createdById + **Satış Kartı** fields: salesChannel? (Satış Kanalı), agencyRepName? (**Acente temsilcisi**, free text, NOT a system user), deliveryDelayPenalty? (Decimal, **Teslim Gecikmesi Ceza Tutarı** — feeds contract `{gecikme_ceza_tutari}`), **masrafKimOder? (`ExpensePayer` ALICI/SATICI — "Masrafları Kim Öder", a single sale-level general-expense payer designation, optional; distinct from the per-line `SaleExpenseItem.payer`; feeds the top-level `{masraf_kim_oder}` tag + its Russian twin `{masraf_kim_oder_ru}` via the static `EXPENSE_PAYER_RU_LABELS` map)**, apartmentFeatures? (Json — sale-specific "Daire özellikleri": a JSON array of the **selected `ApartmentFeatureOption` names** (only the included ones); an empty array `[]` means "Yok" (no features). **Storage format unchanged** — still a name-string array, so historical rows and the contract `{#esyalar}` loop keep working; `parseApartmentFeatures` no longer restricts to a fixed vocabulary so admin-added/custom names survive. Required on the new/edit wizard via a "Yok"-first mutually-exclusive multi-select; see `satislar/apartment-features.ts`. Distinct from Apartment attributes and Project.siteFeatures). `expenseItems` is the relation below. **Proje teslim tarihi** and **Site özellikleri** are NOT stored — pulled read-only from the linked Project (`plannedCompletionDate` / `siteFeatures`). **Sözleşme:** **contractId? (FK→Contract, SetNull, nullable)** — the parent Sözleşme. Written on EVERY new sale (`createContract` wraps even a single-apartment sale in a real Contract + contractNumber); stays null only on legacy rows (the Satış Sözleşmeleri list renders a null-contract sale as its own implicit single-line group). **commissionSource (`CommissionSource`, default MANUAL)** — MANUAL = the typed-in commission; CONTRACT_DISTRIBUTED = set when a multi-daire ACENTE_ILE contract's negotiated commission total is distributed by sale-price ratio into each Sale (editing that sale's commission in the single-sale edit form flips it back to MANUAL). **No `customerId` (v2/Faz 3 — DROPPED):** the "primary buyer" column/relation was removed (migration `20260905100724_drop_sale_customer_id`); the authoritative buyer list is `Contract` → `ContractCustomer` (uniform across every Sale), resolved via `customerIsBuyer` / `saleBuyerNames`. `contractId` is written on every sale (all sales are contract-wrapped after the Faz-3 reseed; still nullable in schema for migration safety) |
| `SaleExpenseItem` (`sale_expense_items`) | **saleId? (nullable, F0)**, **contractId? (FK→Contract, Cascade, F0)**, expenseItem (from `ExpenseItemType` catalog, stored as string), payer (`ExpensePayer` Alıcı/Satıcı), amount, sortOrder — repeatable **Masraf kalemleri**; added/removed individually from the Satış Kartı (like Ofis/Banka lists), not fixed fields. **Sözleşme (F0):** saleId is now nullable — a line is either tagged to a daire (saleId set) or "Ortak" (saleId null, contractId set, contract-level). Existing per-Sale rows keep their saleId and read exactly as before; nothing writes an Ortak line until F3 |
| `Installment` (`installments`) **(v2)** | **saleId? (nullable)**, **contractId? (FK→Contract, Cascade, nullable)**, installmentNo, dueDate, amount — a taksit-plan line attaches to **EXACTLY ONE** of a Sale (DAIRE_BAZLI mode → `saleId` set) or a Contract (**ORTAK** mode → `contractId` set, one shared plan for all daires). No SQLite CHECK — the mutual-exclusivity + mode-match invariant is enforced in the write path (`contract-actions.ts`/`actions.ts`). (`contractEntryId` and the split-provenance model were **removed** in v2.) |
| `Collection` (`collections`) **(v2)** | **saleId? (nullable)**, **contractId? (FK→Contract, Cascade, nullable)**, collectionDate, amountEur (**real EUR** at the collection-day rate), **contractAmount (the amount applied to the debt, in the CONTRACT currency — tahsilat %, kalan, FIFO taksit and fazla ödeme use this)**, originalAmount, originalCurrency, exchangeRateType, exchangeRate? (original→EUR), **contractRate? (original→contract), rateDate? (@db.Date, TCMB bulletin used)**, paymentMethod, notes — amounts produced by `resolvePaymentAmounts` (`src/lib/money`); same saleId/contractId mutual-exclusivity as Installment (mirrors whichever mode the plan it records against uses). (`contractEntryId` removed in v2.) |
| `ExtraWorksCollection` (`extra_works_collections`) | saleId, collectionDate, contractAmount (contract currency, reduces the ek işler balance), amountEur (real EUR), originalAmount, originalCurrency, exchangeRateType, exchangeRate?, contractRate?, rateDate?, paymentMethod, notes — same payment shape as `Collection` |
| `CommissionPayment` (`commission_payments`) | saleId, agentId, **companyId? (nullable relation → Company, mirrors AuditLog.companyId; backfilled from the related Sale for pre-existing rows, populated by the write path going forward; indexed)**, paymentDate, contractAmount (contract currency, reduces the commission balance), amountEur (real EUR, payment-day rate), originalAmount, originalCurrency, exchangeRateType, exchangeRate?, contractRate?, rateDate?, paymentMethod, notes, **createdAt (@default(now()))** — same payment shape as `Collection` |
| `WhatsAppAuthorization` (`whatsapp_authorizations`) | companyId, phoneNumber (unique), role (FINANS/YONETICI only — never SATIS) |
| `NotificationSetting` (`notification_settings`) | companyId, eventType, enabled (unique [companyId, eventType]; missing row = enabled) |
| `AuditLog` (`audit_logs`) | companyId?, userId?, userEmail?, userRole?, action, entityType, entityId?, entityName?, oldValues? (Json), newValues? (Json), ipAddress?, userAgent?, metadata? (Json); indexed on companyId/userId/action/entityType/createdAt |
| `ExpenseItemType` (`expense_item_types`) | companyId, name, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of Satış Kartı expense line-items; managed from the `/admin` company detail card, **never deleted, only deactivated**. Provisioned per company via `catalog-provisioning.ts`. Source for the Satış Kartı "Masraf kalemleri" dropdown (Step 7, `SaleExpenseItem`) |
| `ApartmentTypeOption` (`apartment_type_options`) | companyId, name, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of daire type options (1+1, 2+1, Penthouse, ...); managed from the `/admin` company detail card (Daire Tipleri), **never deleted, only deactivated**. Provisioned per company via `catalog-provisioning.ts`. Source for the Daire Kartı "Tip" field (Step 4) and the grouping key for a project's computed "Daire tipi kırılımı" |
| `FacadeOption` (`facade_options`) | companyId, name, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of daire cephe (facade/orientation) options (Kuzey, Güney, Doğu, Batı, Kuzey-Doğu, ...); managed from the `/admin` company detail card (Cepheler), **never deleted, only deactivated**. Provisioned per company via `catalog-provisioning.ts`. Mirrors ApartmentTypeOption exactly; source for the Daire Kartı "Cephe" field (Step 4) |
| `TcmbRate` (`tcmb_rates`) | bulletinDate (@db.Date), code, forexBuying (Decimal), unit (Int, default 1 — some TCMB rates are per 100 units, e.g. JPY), fetchedAt — **global** (not company-scoped) cache of TCMB bulletins, unique [bulletinDate, code]; makes historical rates reproducible (`src/lib/tcmb.ts`) |
| `CurrencyOption` (`currency_options`) | companyId, name (currency code), isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of para birimi options (TRY, USD, EUR, GBP, RUB); managed from the `/admin` company detail card (Para Birimleri), **never deleted, only deactivated**. Provisioned per company via `catalog-provisioning.ts`. Source for the Firma Kartı bank-account "Para birimi" field (Step 5) AND — intersected with `TCMB_CURRENCY_CODES` — for the payment forms' currency (tahsilat / komisyon / ek iş; `getPaymentCurrencyOptions`). The old hard-coded `CURRENCY_OPTIONS` was removed |
| `ApartmentFeatureOption` (`apartment_feature_options`) | companyId, name, **nameRu? / nameEn? (optional Russian / English name → contract `{esya_adi_ru}` / `{esya_adi_en}`; nameEn added by `20260930120000_contract_language`)**, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of sale-specific "Daire özellikleri" (Buzdolabı, Çamaşır makinesi, ...); managed from the `/admin` company detail card (Daire Özellikleri), **never deleted, only deactivated**. Mirrors the other catalogs (`ApartmentFeatureOptionsSection` + `managed-list-service.ts`) — but is the ONLY catalog with `nameRu`: the shared `ManagedListSection` gains an opt-in "Rusça Adı" column (add input + per-row inline edit) via `supportsNameRu`/`secondaryField`, and `managed-list-service.ts` exposes `updateManagedListItemNameRu` (other 4 catalogs unaffected). Provisioned per company via `catalog-provisioning.ts` (`DEFAULT_APARTMENT_FEATURES`); backfilled by migration `20260813113224_add_apartment_feature_option` (nameRu added additively by `20260815082423_apartment_feature_name_ru`). Source for the new-sale form's **required** Daire Özellikleri multi-select and the Satış Kartı editor; the selected option **names** are stored on `Sale.apartmentFeatures`. Its `name→nameRu/nameEn` maps (`getCatalogNameMaps`, `src/lib/contract/feature-name-maps.ts`) fill `{esya_adi_ru}`/`{esya_adi_en}` in generated contracts |
| `SiteFeatureOption` (`site_feature_options`) | companyId, name, **nameRu? / nameEn? (→ contract `{ozellik_adi_ru}` / `{ozellik_adi_en}`)**, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of "Site özellikleri" (Kapalı otopark, Yüzme havuzu, ...); **6th catalog**, mirrors `ApartmentFeatureOption` exactly (`SiteFeatureOptionsSection` + shared `managed-list-service.ts`, `supportsNameRu`). Provisioned per company via `catalog-provisioning.ts` (`DEFAULT_SITE_FEATURES` with Russian + English names); backfilled by migration `20260815105953_site_feature_option`. Source for the Proje Kartı "Site özellikleri" checkboxes; selected **names** stored on `Project.siteFeatures`. `name→nameRu/nameEn` maps (`getCatalogNameMaps`) fill `{ozellik_adi_ru}`/`{ozellik_adi_en}` |
| `StoreFeatureOption` (`store_feature_options`) | companyId, name, **nameRu? / nameEn? (→ contract `{ozellik_adi_ru}` / `{ozellik_adi_en}`)**, isActive, sortOrder, createdAt — **company-scoped** config catalog (unique `[companyId, name]`, indexed on companyId) of "Dükkan özellikleri" (Çelik giriş kapısı, Duşakabin, ...); **7th catalog**, mirrors `SiteFeatureOption` exactly (`StoreFeatureOptionsSection` + shared `managed-list-service.ts`, `supportsNameRu`). Provisioned per company via `catalog-provisioning.ts` (`DEFAULT_STORE_FEATURES` with Russian + English names, 14 items — replaces the sample template's former hardcoded "8.2 DÜKKAN ÖZELLİKLERİ" static text); added by migration `20260820114550_add_store_feature_option`. Source for the Proje Kartı "Dükkan özellikleri" checkboxes; selected **names** stored on `Project.storeFeatures`. `name→nameRu/nameEn` maps (`getCatalogNameMaps`) fill `{ozellik_adi_ru}`/`{ozellik_adi_en}` inside `{#dukkan_ozellikleri}` |
| `ContractTemplate` (`contract_templates`) | companyId, **type (`ContractTemplateType` TEKLI/TOPLU, default TEKLI)**, **language (`ContractLanguage` TR/TR_RU/TR_EN, default TR_RU — every pre-existing template is Turkish-Russian bilingual)**, fileKey (R2 object key for the uploaded **.docx**), originalFileName, uploadedByName (snapshot), isActive, uploadedAt — **company-scoped** (each tenant uploads its OWN Word contract templates). **One active row per company PER (type, language) slot** — six independent slots (TEKLI/TOPLU × TR/TR-RU/TR-EN), each a SEPARATE file (no language-conditional blocks: the templates are side-by-side two-column tables, which docxtemplater can't collapse): uploading a new template deactivates only the SAME slot's active row(s) in a transaction — old rows and their R2 objects are **retained** (history), never hard-deleted. Managed from the **Firma Kartı** (`tanimlar/firma-ayarlari`) as six upload slots (a row per language, Tekli/Toplu columns), FINANS read/write, YONETICI read-only, SATIS blocked. **Sözleşme dili is chosen on EVERY "Sözleşme Oluştur"** (required radio "Hangi dilde sözleşme oluşturmak istiyorsunuz?", no default, `components/contract-language-picker.tsx`; a language without an active template of that type is disabled "şablon yüklenmemiş") — it is NOT stored on the Contract. `generateContract(saleId, language)` / `generateBundledContract(…, contractId, language)` validate it server-side (`parseContractLanguage`, `src/lib/contract/language.ts`), load that slot's template, suffix the file name (`…-tr-en.docx`) and write `language` to the GeneratedContract row + audit metadata. The fill data is language-agnostic: `fill.ts` always fills BOTH `*_ru` and `*_en` tags (`{esya_adi_*}`, `{ozellik_adi_*}`, `{masraf_kim_oder_*}` — `EXPENSE_PAYER_RU_LABELS`/`EXPENSE_PAYER_EN_LABELS`); dates/amounts stay Turkish-formatted on every side. Filled from card data by `src/lib/contract/fill.ts`. Indexed on [companyId, type, language, isActive] |
| `GeneratedContract` (`generated_contracts`) | **saleId? (nullable)**, **customerId? (nullable, FK→Customer, Cascade)**, **contractId? (nullable, FK→Contract, SetNull — the Sözleşme this doc belongs to; written by both generate actions going forward, null on legacy rows; powers the Sözleşme Kartı "Sözleşme Geçmişi" via `[contractId, generatedAt]`)**, templateId? (FK→ContractTemplate, SetNull), fileKey (R2 object key for the filled **.docx**), fileName, generatedByName (snapshot), generatedAt, **language? (`ContractLanguage` chosen at generation — shown as a badge in Sözleşme Geçmişi / Toplu Sözleşme Geçmişi; null on rows generated before the picker)** — one filled contract. **Two shapes:** single-sale (TEKLI, `saleId` set, `customerId` null, no `includedSales`) — created by `generateContract` from the Satış Kartı; and **bundled** (TOPLU, `saleId` null, `customerId` set, one `GeneratedContractSale` per apartment) — created by `generateBundledContract` from the Müşteri Kartı. **Regenerating appends a new row** (history retained). Bundled rows surface on the Müşteri Kartı (by customerId, "Toplu Sözleşme Geçmişi") AND each included Satış Kartı (via `includedSales`, "Toplu Sözleşme" badge). FINANS only. Indexed on [saleId, generatedAt] + [customerId, generatedAt] |
| `SignedContractUpload` (`signed_contract_uploads`) | contractId (FK→Contract, Cascade), fileKey (R2 object key, **PDF only**), originalFileName, fileSizeBytes, uploadedById? (FK→User, SetNull), uploadedByName (snapshot), uploadedAt — the **İmzalı Sözleşme**: the wet-signed contract scanned/photographed by the user and uploaded as a PDF from the Sözleşme Kartı (bottom section). **Append-only** — every upload is its own row (never overwritten), listed newest-first with date/uploader/"Görüntüle / İndir" (presigned URL), mirroring the "Sözleşme Geçmişi" list. Action `uploadSignedContract` (`sozlesmeler/[id]/actions.ts`): `requireUser` — **all roles** (FINANS/SATIS/YONETICI) may upload/view for now (to be revisited in the role-permission rework); rejected on a cancelled contract; `PDF_ONLY_TYPES` + default 10 MB; audit `SIGNED_CONTRACT_UPLOADED` / entityType `CONTRACT`. Migration `20260927120000_signed_contract_uploads`. Indexed on [contractId, uploadedAt] |
| `GeneratedContractSale` (`generated_contract_sales`) | generatedContractId (FK, Cascade), saleId (FK, Cascade) — join table listing which sales/apartments a **bundled** (TOPLU) `GeneratedContract` covers. Single-sale contracts don't use it (they carry `saleId` directly). Unique [generatedContractId, saleId], indexed on [saleId] |
| `Contract` (`contracts`) **(v2)** | companyId, contractNumber (**human-readable, `@@unique([companyId, contractNumber])`** — `{year}-{seq}` via `src/lib/contract/contract-number.ts`, gap-free per `ContractCounter`), contractDate, paymentEntryMode (`ContractPaymentEntryMode`, default DAIRE_BAZLI — see enum: DAIRE_BAZLI vs **ORTAK**; **permanently LOCKED once any installment exists**), negotiatedCommissionTotal? (single negotiated total for a multi-Sale ACENTE_ILE contract, distributed into each Sale's commission via `distributeByPriceRatio`), **currency (default "EUR" — the contract's ONE currency), eurRate (Decimal, default 1 — LOCKED contract rate, original→EUR), rateSource? (`ExchangeRateType`; null for EUR), rateDate? (@db.Date), manualEurTotal? (MANUEL mode: the entered EUR equivalent of the Satış Fiyatı; trace only — math uses eurRate)** (see "Çoklu para birimi kuralları"), **cancelledAt? / cancelledById? (Faz 5c — Sözleşme İptali)**. The **layer ABOVE Sale**: 1 Contract groups 1+ Sales (each keeping its own price/commission) signed by 1+ buyers (`ContractCustomer`, the **single uniform buyer list**). **`cancelledAt` DOLU = contract cancelled** — the SOLE lock indicator (no status enum): `cancelContract` İPTAL's every Sale + frees every apartment + stamps cancelledAt/By in one atomic tx, IRREVERSIBLE, and the contract goes read-only (every mutation action guards via `isContractCancelled`). Per-Sale cancellation was REMOVED — this is the only cancel path. `cancelledBy`/`sales`/`customers`/`expenseItems` + (ORTAK) `installments`/`collections` are the relations. Written on every sale creation (`createContract`) + edited via `contract-actions.ts` (Part C). Indexed on [companyId] |
| `ContractCustomer` (`contract_customers`) **(v2)** | contractId (FK, Cascade), customerId (FK, Cascade), sortOrder, **ownershipPercent? (Decimal, nullable, display-only)** — the contract's **single, authoritative buyer set** (1+), applied **UNIFORMLY to every Sale** in the contract (v2: there are NO per-apartment buyer subsets — a buyer wanting a different combination gets a separate Contract). The write paths (`replaceContractBuyers`/`reconcileContractPrimaryBuyer` in `src/lib/contract/sync-customers.ts`) manage it; the sortOrder-0 buyer is the contract's PRIMARY (source of the singular alici_* contract-detail tags). **ownershipPercent** is INFORMATIONAL/display only — **NO sum-to-100 validation**, no user-facing "primary"; null for all → even split (100/n) shown at display. Feeds the "Y alıcı var" summary + the `{#alicilar}` contract loop (Faz 2). Unique [contractId, customerId], indexed on [customerId] |
| `ContractInitialSalesRep` (`contract_initial_sales_reps`) | contractId (FK, Cascade), userId (FK→User, Restrict), sortOrder, createdAt — **İlk Satış Temsilcisi(leri)** ("Sözleşmeyi yapan temsilci"), 1+ people. Written ONCE by `createContract` (wizard multi-select, active users only) and **never changed** (no add/remove, no history). Unique [contractId, userId], indexed on [userId]. Migrated from the old `Sale.salesManagerId` |
| `ContractCurrentSalesRep` (`contract_current_sales_reps`) | contractId (FK, Cascade), userId (FK→User, Restrict), addedAt — **Güncel Satış Temsilcisi(leri)**, 1+ people; the person dimension of **every report/list** (Satış Ekibi, Acente raporu, Genel Bakış tables, Satış Sözleşmeleri list/filter/Excel, Acente Kartı). Starts as a COPY of İlk at creation (`createContractSalesReps` in `src/lib/contract/sales-reps.ts`); then add/remove from the Sözleşme Kartı (`addCurrentSalesRep`/`removeCurrentSalesRep` in `sozlesmeler/[id]/actions.ts`, `requireFinans`, row-locked tx): **only ACTIVE users can be added**, **at least one must remain**, closed on a cancelled contract. A deactivated user already assigned stays listed with "(pasif)" until removed by hand. A daire split off into its own contract (`removeApartmentFromContract`) copies both sets (`copyContractSalesReps`). Unique [contractId, userId]. Migrated from the old `Sale.salesRepId` |
| `ContractSalesRepHistory` (`contract_sales_rep_history`) | contractId (FK, Cascade), userId? (FK→User, SetNull), userName (snapshot), action (`SalesRepChangeAction` ADDED/REMOVED), changedById? (FK→User, SetNull), changedByName (snapshot), changedAt — **append-only** history of the Güncel set (CustomerNote-style): one row per add/remove. Creation writes an ADDED row per initial (copied) member, so the history alone reproduces the current list; migrated rows say "Sistem (veri taşıma)". Shown in the Sözleşme Kartı "Tarihçe" dialog. Indexed on [contractId, changedAt] |
| `ContractCounter` (`contract_counters`) **(F0)** | companyId (FK, Cascade), year, lastSeq, updatedAt — gap-free per-company, per-year sequence backing `contractNumber` (bumped in the contract-create transaction via `reserveContractNumber`). Unique [companyId, year] |

> **Satış Temsilcileri are contract-level and multi-person (Madde 3, 2026-09-27)** — see the
> `ContractInitialSalesRep` / `ContractCurrentSalesRep` / `ContractSalesRepHistory` rows. They reference
> **any user of the company (no role restriction)** — do not assume the SATIS role. UI labels: **"İlk Satış
> Temsilcisi"** + small "(Sözleşmeyi yapan temsilci)", **"Güncel Satış Temsilcisi"**. The wizard only asks for
> İlk (multi-select, "Yeni Satış Temsilcisi Ekle" passive-user quick-add kept); the single-sale edit form
> (`SaleForm`, now edit-only — `createSale` was removed) has no rep fields. **Acente +
> commission are driven by `salesChannel`** (required going forward; existing sales keep their null
> channel untouched): `ACENTE_ILE` → the Acente (required) + Acente Temsilcisi (free text) fields are
> shown and the commission is entered manually; `FIRMA_DIREKT` / `FIRMA_TEMSILCISI_DIREKT` → those two
> fields are hidden and cleared, and commission = 0. `planContract` keys commission off
> `salesChannel === "ACENTE_ILE"`, **not** agent presence; the create/edit actions also null
> `agentId`/`agencyRepName` for direct channels (defense in depth), and the wizard shows/hides those
> fields reactively when the channel changes.
>
> **Commission VISIBILITY is gated on `salesChannel === "ACENTE_ILE"` consistently everywhere** (not on
> `agentId` presence, so a legacy/inconsistent row with a stray `agentId` but a null/direct channel
> never leaks commission): the Satış Kartı Komisyon section + Fiyat Özeti commission fields render only
> for `ACENTE_ILE`; the shared `getAgentSalesWithCommission` helper (Acente Kartı "Satışlar ve
> Komisyonlar" + `raporlar/emlakcilar/[agentId]` drill-down) filters `salesChannel: "ACENTE_ILE"`; and
> the Acente Fişi PDF route applies the same filter. A sale therefore never shows commission in one
> place while hiding it in another.

All tables/fields are `@map`'ed to snake_case; Prisma model/field names in code stay camelCase.
Schema runs on **PostgreSQL** (migrated off SQLite). Prisma enums are now **native Postgres enum
types** (were TEXT on SQLite — the conversion was automatic when the fresh baseline migration was
generated); `Decimal` maps to `NUMERIC` (real fixed-point, so money precision is exact). The
migration history was **reset to a single fresh baseline** against Postgres (the old SQLite
migrations, which used `PRAGMA` + table-rebuild `INSERT...SELECT` patterns, could not replay on
Postgres and were deleted) — this is fine because all pre-migration data was disposable test data.

> **Known cosmetic difference (case/collation):** all `contains` text filters (global search, sales
> list, report filters, WhatsApp bot, audit-log email) carry `mode: "insensitive"` so
> case-insensitive substring search behaves as it did on SQLite. **But** Postgres's default collation
> orders Turkish-specific letters (ç, ğ, ı, ö, ş, ü) differently from SQLite's binary ordering, so
> `orderBy` on name/text columns can sort those rows in a slightly different order than before. This
> is **cosmetic only** (no data-correctness impact) and deliberately left as-is — do not "fix" it with
> per-query collation unless a full Turkish-collation pass is explicitly scoped. Note `mode:
> "insensitive"` (ILIKE) still does NOT case-fold Turkish İ/ı, Ğ/ğ etc. — that matches SQLite's prior
> behavior; true Turkish-accent-insensitive search (citext/unaccent) is out of scope.

## Roles

- **YONETICI** (company owner): read-only everywhere, including commission data and the audit log;
  no access to data-entry forms.
- **FINANS** (finance team): full read/write access to everything, including commissions, quick
  add/collection actions, Excel import, settings, and the audit log.
- **SATIS** (sales team): **⚠️ GEÇİCİ (2026-09-11 itibarıyla) — şu an FINANS ile TAM okuma-yazma
  eşitliğinde** (Raporlar + komisyon görünürlüğü dahil her yer). Bu, işverenin bilinçli **geçici**
  kararıdır (güvenlik gözden kaçması değil); **kalıcı mimari DEĞİL.** Eski durum: SATIS yalnız
  `/musteri-fisi`'ye kısıtlıydı, komisyon/rapor/veri-girişi/ayarlar yasaktı. **Pending: kapsamlı
  SATIS/FINANS/YONETICI rol-yetki yeniden yapılandırması** sıfırdan planlanıyor — o zamana dek SATIS
  = FINANS. Geri almak için: `RESTRICT_SATIS_TO_MUSTERI_FISI` (proxy.ts) → `true`; `requireFinans`
  (guards.ts) → yalnız `"FINANS"`; `requireNonSatisPage` içindeki SATIS redirect'i aç; nav-items
  Raporlar/Hızlı `roles` kısıtlarını + tanimlar sayfa redirect'lerini + `canEdit`/gate'leri geri koy
  (hepsi `GEÇİCİ (2026-09-11)` yorumuyla işaretli — `grep "GEÇİCİ (2026-09-11)"`). YONETICI salt-okunur
  ve FINANS bu değişiklikten **etkilenmedi**.

The generated Müşteri Bilgilendirme Formu PDF itself must never include commission information,
regardless of the viewing role. **This is a DOCUMENT-level invariant (no role sees commission in that
PDF, including FINANS/YONETICI) — NOT a SATIS gate — so it is untouched by the temporary SATIS parity
above.** WhatsApp authorizations are likewise restricted to FINANS/YONETICI so the bot can never leak
commission data to a SATIS-equivalent number — this is about **WhatsApp phone-number authorization
role** (`WhatsAppAuthorization.role`, never SATIS at the data level), a separate subsystem from the
app-login SATIS user, so it is also **out of scope** for and untouched by the temporary parity change.

**Passive users** (`src/lib/passive-user.ts`): the "Yeni Satış Temsilcisi Ekle" flow on the Sözleşme wizard
creates real `User` rows by name only, made un-loginable via a placeholder `@pasif.fora.local` email
and a random unknowable password. An admin can later convert one into a real account **from the
`/admin` panel's company-detail Kullanıcılar section** (Part C/D: the in-app `tanimlar/kullanicilar`
page was removed; user management is admin-only) by editing the user's name + real email + a new
password. (Per-company seat limits for pricing tiers are planned — enforce on all user-creation
paths, including this quick-add.)

## Deployment

Deployed on Railway (`railway.json`): Nixpacks builder pinned to Node 20 (`NIXPACKS_NODE_VERSION`,
also pinned via `.node-version`/`.nvmrc` — packages require Node 20+), start command is
`prisma migrate deploy && npm run start`, healthcheck on **`/api/health`** (a dedicated
unauthenticated `200 "ok"` route — `src/app/api/health/route.ts`, exempted from the auth middleware in
`src/proxy.ts`). **Do not point the healthcheck back at `/`**: the root path redirects unauthenticated
traffic to `/login` (307) via the middleware, so the platform probe never gets a 200 — this caused a
full 502 outage on 2026-08-29 (Railway healthcheck reports `service unavailable`, kills the container
with SIGTERM after the 5-min window, and the *same known-good image* fails identically). Database is
**PostgreSQL** via a **Railway Postgres plugin** (`@prisma/adapter-pg`/node-postgres; see
`prisma.config.ts` / `src/lib/prisma.ts`, `DATABASE_URL` is injected by the plugin). Each Railway
service has its OWN Postgres plugin — the `master`/production service and the `staging` service point
at **separate databases**. No persistent volume is needed for the DB anymore (Postgres is a managed
service); the logo data-URI-on-row design now simply lives in Postgres. The build no longer needs the
python3/gcc native toolchain (that was only for compiling `better-sqlite3`; `pg` is pure JS) — it was
removed from `railway.json`/`nixpacks.toml`.

> **Environments & git-branch workflow (staging vs production).** Two Railway services:
> - **production** — auto-deploys from the **`master`** branch, injects the production Postgres
>   `DATABASE_URL`.
> - **staging** — auto-deploys from the **`staging`** branch, injects a SEPARATE staging Postgres
>   `DATABASE_URL`.
>
> **Daily development happens on the `staging` branch** and is pushed there → Railway deploys it to the
> staging environment. Local dev points at the **staging Postgres** (NOT a personal/local DB — its URL
> lives in the gitignored `.env`; see `.env.example`), so local work and the deployed staging site
> share one database. When work
> is finished and tested on staging, **`staging` is merged into `master` and pushed → THAT is what
> deploys to production.** **Never push day-to-day work directly to `master`.** Before relying on this,
> confirm in the Railway dashboard that the production service watches ONLY `master` (a
> misconfiguration where production also builds `staging` would ship untested code to production).

> **Development machine model (since 2026-09-26): ONE machine + remote desktop.** All development
> happens on a **single main development machine** (the one holding `C:MFP`). When the user works from
> another computer, they connect to THIS machine with **Chrome Remote Desktop** — a remote screen
> session, NOT a second git clone. There is no second working copy and nothing to "sync" between
> machines. The former second computer's project folder was renamed to `C:MFP-ESKI` and is **not used
> for development** — never treat it as a live checkout. The earlier two-machine workflow (independent
> clones kept in sync via `git pull`/`git push`, copying `.env` by hand between machines, "the other
> machine applied a migration" drift) is **OBSOLETE** — ignore any older note, memory or commit message
> that assumes it. Normal git discipline applies: meaningful commits, and commit/push only with the
> user's approval.

> **Local dev — no SQLite/Turbopack caveat anymore.** The old rule ("keep the SQLite `dev.db` outside
> the repo root or `next dev` Turbopack loops into a CPU-pegging recompile storm") is **OBSOLETE**: it
> existed only because `better-sqlite3` churned a `dev.db` file that Turbopack watched. With Postgres
> (a network service, not a watched file in the tree) there is no DB file to churn, so that whole class
> of freeze is gone — `DATABASE_URL` just points at the staging Postgres. (The separate
> `next dev --webpack` choice for the Turbopack dev-worker fork-bomb, and the Prisma-in-`proxy.ts`
> edge-bundling crash, are UNRELATED and still stand.)

### Staging DB — safety rules (every session)

Local dev points at the **same staging Postgres that the deployed staging site uses**, so any destructive
command run locally hits the staging site's data and can break its deploy. Normal app writes (entering
sales, collections, etc. through the UI) are fine — the rules below are about schema/bulk operations and
exist to avoid **accidentally corrupting staging data or breaking the staging deploy** (they are general
good practice; they are not about syncing machines — there is only one, see "Development machine model").

- **Never run `npm run db:seed` / `prisma db seed`.** `prisma/seed.ts` starts with `deleteMany()` on every
  table (Company, User, Sale, Collection, …) — it wipes the whole staging DB.
- **Never run `prisma migrate reset`, `prisma db push --force-reset`, or accept a Prisma "reset the
  database?" prompt.** If `migrate dev` reports drift and wants to reset, STOP and ask the user — a reset
  would wipe the staging data; find out where the drift came from instead.
- **Migration discipline:** only create/apply a migration (`npm run db:migrate`, `prisma migrate deploy`)
  when it will be committed and pushed to `staging` in the same session. It is applied to the staging DB
  immediately, while the deployed staging site still runs the OLD code — a migration that drops/renames
  columns breaks the staging site until the matching code is pushed and deployed. Never edit or delete an
  already-applied migration folder. (Railway's staging deploy runs `prisma migrate deploy` against the
  same DB, which is a no-op for already-applied migrations.)
- **Write-mode scripts** in `scripts/` (e.g. `--apply` repair scripts, `seed-yigit.ts`,
  `f3-reseed-contracts.ts`) must only be run with the user's explicit go-ahead; prefer their dry-run mode.

**Connecting the dev machine to the staging DB** (e.g. after the TCP proxy host/port changes). Railway project `gentle-generosity`; the staging DB
service is named **`Postgres`** (environment `staging`). **`Postgres-2YWH` is the PRODUCTION database —
never read its URL into a local `.env` and never touch it from the dev machine.** The staging DB is
reachable from outside Railway only through its **TCP proxy** (enabled 2026-09-25; host
`*.proxy.rlwy.net:<port>`), whose full URL is the `Postgres` service's **`DATABASE_PUBLIC_URL`**
variable (the plain `DATABASE_URL` there is the internal `postgres.railway.internal` host, unreachable
locally). To (re)set the `.env`:
1. `railway status` first — the CLI remembers its last link and may be pointing at **production**.
   Link with `railway link --project <gentle-generosity id> --environment staging --service fora`.
2. `railway variables --service Postgres --environment staging --json` → before using the value, check
   `RAILWAY_ENVIRONMENT_NAME=staging` and `RAILWAY_SERVICE_NAME=Postgres`; write only the
   `DATABASE_URL="…"` line (never echo the URL/password to the terminal; save UTF-8 without BOM).
3. Verify read-only: the newest `_prisma_migrations` row must equal the newest `prisma/migrations`
   folder. If the proxy is disabled/re-enabled in Railway, host/port change → repeat step 2.
A leftover `DATABASE_URL=file:…` (SQLite era) makes every DB page 500 (pg adapter → `ECONNREFUSED`).
Also check for a **stale `next dev` from an earlier session** holding port 3000 with the old `.env` —
a new `npm run dev` then silently moves to 3001 and exits, and requests to 3000 hit the stale server.

Security headers + CSP are set in `next.config.mjs` (`X-Frame-Options: DENY`, `nosniff`, HSTS, and a
CSP; `script-src`/`style-src` use `'unsafe-inline'` as a documented tradeoff for next-themes/Framer/
Vanta/tsParticles, and `'unsafe-eval'` is dev-only for HMR). Server Actions body limit is raised to
**12 MB** there because several uploads go through Server Actions as multipart FormData and are
validated at up to **10 MB** (apartment plan, customer passport PDF, agent signature circular,
contract `.docx` template — see `MAX_FILE_SIZE_BYTES`/`MAX_DOCX_SIZE_BYTES`). Next rejects an oversize
action POST with "Body exceeded Nmb limit" as an **uncaught 500 BEFORE the action's own size check
runs**, so this limit must exceed the largest allowed upload + multipart overhead. (Was 3 MB, which
500'd any 3–10 MB upload — e.g. a 7 MB Daire planı; fixed 2026-09-12. Client dialogs also guard the
size for a friendly toast instead of the 500.)

**Production domain:** production is served ONLY at **`https://forapp.online`** (Cloudflare DNS, proxied;
since 2026-09-17 the generated `fora-production.up.railway.app` domain was deleted and returns a Railway
404). **`NEXTAUTH_URL` must be a plain URL** (`https://forapp.online`): a markdown-link paste
(`[https://…](https://…)`) once made NextAuth v4's `assertConfig` throw `Invalid URL` on every
`getServerSession`/`getToken` call → a full outage (login included). The project is NextAuth **v4** —
there is no `trustHost` option (that's Auth.js v5). Staging: `https://fora-staging.up.railway.app`.

Required/used env vars (see `.env.example`): `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`,
`ADMIN_SECRET`, and — for the WhatsApp integration — `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
`TWILIO_WHATSAPP_NUMBER`, `WHATSAPP_AUTHORIZED_NUMBERS` (legacy single-tenant fallback only),
`ANTHROPIC_API_KEY` (Claude, used by `whatsapp-ai.ts`), and — for R2 file storage (`src/lib/storage/`) —
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`.

**`TZ=Europe/Istanbul` (Railway service variable).** Railway containers run in UTC by default. Dates are
stored as the instant of Turkish local midnight (DatePicker → `2026-09-27 21:00 UTC` for 28.09), so on a
UTC server every server-side `toLocaleDateString`, PDF/Word date and `getMonth()` grouping showed the
PREVIOUS day (verified 2026-09-28 on staging: server HTML rendered a 28.09 collection as "27.09.2026").
Set on **staging** 2026-09-28. **PREREQUISITE before the next production release: add
`TZ=Europe/Istanbul` to the production service too.** The TCMB layer and the date-range filters do not rely
on it (`istanbulDateKey`, `parseRangeStart/End`).

**Calendar-day rule — one place: `src/lib/date-range.ts` (`APP_TIME_ZONE = "Europe/Istanbul"`).** A bare
`YYYY-MM-DD` (WhatsApp bot tools, Log Kayıtları filter, hand-crafted URL) is a **Turkish** calendar day:
`parseRangeStart/End` → 00:00:00.000 – 23:59:59.999 Europe/Istanbul (`istanbulDayStart/End`, Intl
offset, not a hard-coded +3). A full ISO instant (the Satış Sözleşmeleri filter, emitted by the browser)
is used verbatim. Never `new Date("YYYY-MM-DD")` (UTC midnight = 03:00 in Turkey) for filters.
`istanbulDateKey` (also used by `tcmb-core.ts`) gives an instant's Turkish day. Test: `npm run
test:dates` (must pass under TZ=UTC and TZ=Europe/Istanbul).

## Conventions

- Server actions return `{ error: string }` or `{ success: true, ... }` — never throw across the
  action boundary; catch and convert to the error shape with a Turkish message.
- Validate all action input with a zod schema (colocated per feature, e.g. `sale-schema.ts`) via
  `safeParse`, surfacing `parsed.error.issues[0]?.message` as the error string.
- Every cross-entity reference in an action (project/apartment/customer/agent/sales-rep
  user ids) is re-verified server-side against `companyId` before use — never trust ids from the client
  beyond existence + tenant checks.
- **ORTAK collection-entry rule (data-integrity invariant):** a Sale whose Contract is **ORTAK** keeps
  its taksit/tahsilat at the Contract level (`Collection.contractId` set, `saleId` null). A per-Sale
  collection on such a sale is invisible on the Sözleşme Kartı and corrupts the contract's Kalan/Ortak
  Tahsilat totals. So `createCollection` **rejects** (defense-in-depth) any write targeting an
  ORTAK-contract sale, and every collection-add UI hides that path for ORTAK: the per-sale sections are
  gated (`showInstallmentsAndCollections`), the sidebar Hızlı Tahsilat picker
  (`quick-collection-actions.ts`) excludes ORTAK sales, and the header-search row routes ORTAK to the
  contract-level `createContractCollection` instead. Fixed a bug where the search "Tahsilat"
  quick-action wrote per-Sale ORTAK collections (bypass independent of `/satislar/[id]`).
- Money is stored/passed as EUR-denominated `Decimal`; format for display with `formatEUR` from
  `src/lib/format.ts` (never hand-roll `Intl.NumberFormat` calls elsewhere).
- **Objects spread into a Prisma `data`/`select`/`where` must be typed from Prisma** (e.g.
  `Pick<Prisma.SaleUncheckedUpdateInput, …>`). TypeScript does NOT excess-property-check spreads or
  variables, so a stale key passes `tsc` and only fails at runtime ("Unknown argument"). This is how the
  2026-09-28 money-column rename broke Sale edit (`computeSalePricing` still returned `…Eur` keys).
- **List filters are never in the URL** (user rule). Filters/page live in the tab's sessionStorage via
  `src/lib/list-filter-storage.ts` (restored on back-navigation and reload; gone in a new tab, on tab
  close and on logout — `clearAllListFilters()` in both sign-out buttons). Server-side filtered lists
  fetch through a server action (`/satislar`: `list-actions.ts` → `list-data.ts` →
  `fetchFilteredSales`, the same filter the Excel export uses); client-side lists (`/tanimlar/daireler`)
  filter in memory. While a saved filter is being restored the page's first HTML hides
  `[data-list-results]` and shows `[data-list-skeleton]` (`listRestoreScript` + `globals.css`) so
  unfiltered rows never flash; stale saved values (deleted project/agent/rep…) are dropped silently.
- Enum values stay as Turkish-domain constants (e.g. `YONETICI`, `MUSAIT`, `GECIKMIS`) and are
  translated to display labels only through the `*_LABELS` maps in `src/lib/labels.ts` /
  `installment-status.ts` — don't inline Turkish strings for enum values in components.
- Audit-log mutating actions and notify on the relevant business events, mirroring the existing calls
  in `satislar/actions.ts` (`createAuditLog` + `sendWhatsAppNotification`). Both are best-effort and
  must never break the action.
- Untrusted uploaded bytes are validated by content signature, not just declared MIME type (see the
  logo upload in `firma-ayarlari/actions.ts` and the `.xlsx` check in `ice-aktar/actions.ts`); Excel
  cell values are sanitized against formula injection (`src/lib/excel/sanitize-cell.ts`).
- Path aliases: `@/*` maps to `src/*` (see `tsconfig.json`).
- **Porting a visual component from a reference example:** use the reference's exact hardcoded colors
  (e.g. `#FF057A` / `#0883FF`), NOT the app's theme tokens (`--primary`, `--chart-*`, …) — unless the
  user asks for theme colors or the reference itself uses semantic/theme colors. (Standing user rule.)

## Çoklu para birimi kuralları

> **UYGULANDI — Faz 2 tamamlandı (commit 1–10, staging, 2026-09-29).** Sözleşme para birimi seçicisi
> açık (`CONTRACT_CURRENCY_SELECTION_ENABLED = true`); aşağıdaki kurallar GÜNCEL davranıştır. Uygulama
> ayrıntıları: Architecture › çoklu para birimi paragrafları (kur katmanı, TCMB, gösterim, para birimi
> değiştirme). Production'a geçmeden önce: `TZ=Europe/Istanbul` production servisinde de ayarlanmalı.
> (Implemented — these rules describe CURRENT behavior.)

**Currency and scope**
- Currency is **one per contract**; every daire in a contract uses the same currency. It is chosen when
  the contract is created.
- Liste Fiyatı (Brüt/Net), Satış Fiyatı, Komisyon, Baz Fiyat, discounts (indirimler), ek işler, masraf
  kalemleri and the taksit plan are held **in the contract currency**. Komisyon payments are also in the
  contract currency.
- The Daire Kartı list price carries a currency (default EUR). On a sold daire the Daire Kartı shows the
  **sale's** currency.
- The list price is never converted automatically; it is entered by hand. When the currency or the price
  is changed by hand, the existing yellow warning appears unchanged — no new warning text.
- Fields with "Eur" in their name will hold the **contract currency**, not EUR; the renaming decision is
  made from the Faz 1 report.
- Existing test data migrates as EUR with rate 1.

**Exchange rate (kur)**
- Rate entry has two modes: **automatic (TCMB)** or **manual** (for sale negotiation).
- In manual mode on a contract the user does not enter a rate but the **EUR equivalent of the Satış
  Fiyatı** (e.g. 100.000 EUR for 5.000.000 TRY); the rate is derived from it.
- The contract rate is stored **locked to the contract**. EUR equivalents are computed from the stored
  rate through **one shared function**; never re-implemented anywhere.

**Collections (tahsilat) and komisyon payments**
- Default unit is the contract currency; another currency may also be entered. An amount entered in
  another currency is applied **at its contract-currency equivalent** (TRY collection on a USD contract →
  the USD equivalent of the TRY is booked).
- In manual mode with another currency the user enters the contract-currency equivalent; the EUR
  equivalent is computed from that day's TCMB cross rate.
- **Realized** amounts (tahsilat, komisyon payment) convert to EUR at **that day's rate**. **Unrealized**
  amounts (sale, remaining debt, overdue taksit) convert to EUR at the **contract rate**.
- Tahsilat yüzdesi, kalan borç and taksit status are **always computed in the contract currency**.
- Kur farkı = the collection's EUR at the daily rate − the same collection's EUR at the contract rate;
  shown with a small green (gain) / red (loss) marker.

**Changing the contract currency**
- Free when there are no collections and no komisyon payments. Otherwise a red, prominent warning:
  "Sözleşme para birimini değiştirirseniz, kayıtlı tüm tahsilatlar silinecektir." The warning states how
  many records will be deleted.
- Collections and komisyon payments are deleted; a summary of the deleted records is written to the
  **audit log**. Price amounts keep the same numbers; the rate is re-entered. Disabled on a cancelled
  contract.
- To be revisited once real data entry starts.

**Display**
- Cards, fişler, the contract list: in the contract's own currency, with the EUR equivalent small and
  muted in parentheses: "125.000 USD (135.000 €)".
- Raporlar and Genel Bakış: always EUR; for non-EUR contracts the contract amount small and muted in
  parentheses: "135.000 € (125.000 USD)".
- The parentheses appear only for non-EUR contracts and only in row-level tables — never on totals or
  summary cards. Rows with parentheses must not shift/misalign. Excel gets a separate
  "Sözleşme Para Birimi Tutarı" column.
- **MOST CRITICAL RULE:** in Raporlar and Genel Bakış **raw amounts are never summed**; every total is
  computed from EUR equivalents.

## Pending / backlog (agreed with the user, not started)

- **"Toplam Gelir" → "Toplam Satış Fiyatı" rename, remaining places.** The Genel Bakış summary CARD was
  renamed (2026-09-18); still pending: the "Proje Bazlı Özet" table column header in
  `app/(app)/dashboard-client.tsx` and any report-page labels (`grep -rn "Toplam Gelir" src`). Label
  only — `totalRevenueEur` and its calculation stay the same. Confirm scope with the user first.
- **Remove Claude tooling files from the repo (deferred 2026-09-25).** Goal: no Claude-related files in
  the deployed repo; skills live globally in `~/.claude/skills`. Today `.claude/skills/**` (~165 ECC
  skill files) and `.claude/settings.local.json` are TRACKED and ship to production. Untracked but at
  risk of leaking via `git add .`/`git add -A`: `.agents/`, `skills-lock.json`, and
  `.claude/skills/brag-slim` (a symlink with an ABSOLUTE local path — broken in any other checkout and on
  Railway). **Until the cleanup: stage files explicitly by path, never `git add .`/`-A`.** `CLAUDE.md`
  itself stays tracked (separate decision — the post-commit hook and this file's workflow depend on it).
  False positive when grepping: `src/app/(app)/raporlar/agents-report-tab.tsx` is real app code.
- **Per-company user (seat) limits** tied to pricing tiers — see Passive users under Roles.

## Keeping this file current

CLAUDE.md is the first thing a new session reads — treat it as part of the change, not an
afterthought. When a commit adds/changes a model or enum, a route or page, a server action, an
integration (WhatsApp/Twilio/Anthropic/PDF/Excel), an env var, or a role/permission rule, update the
matching section here in the same change. A **git `post-commit` hook** (`scripts/hooks/post-commit`,
installed into `.git/hooks/`) prints a reminder when a commit touches those significant areas without
also touching CLAUDE.md — it's advisory (never blocks the commit). Run `npm run hooks:install` (or
`bash scripts/hooks/install.sh`) after cloning to enable it.

**Standing rule — codebase-memory graph auto-refresh on every commit.** The same `post-commit` hook
also refreshes the local **codebase-memory** knowledge graph after each commit, so the graph never
drifts from the code. It runs `codebase-memory-mcp cli index_repository --name MFP --mode fast`, which
is **hash-incremental** (only changed/deleted files are re-processed — a no-op when nothing changed)
and takes well under a second. This is a purely local, **detached background** step: it never touches
git, never gets pushed, and **degrades gracefully** — if the codebase-memory binary isn't installed
(fresh clone, CI, a teammate without it) it is silently skipped and the commit is unaffected. On this
Windows dev box the hook resolves the 8.3 short home path (`C:\Users\GER~1`) via the Windows FSO before
invoking the binary, because a non-ASCII home (`C:\Users\Göçer`) breaks the graph DB writer — mirroring
the `USERPROFILE`/`HOME` override in `.mcp.json`. Output goes to `.git/codebase-memory-refresh.log`.
**This is now a standing part of the commit workflow — it happens automatically, no need to ask about
or run a manual re-index each time.**

**Code search — graph or grep? (agreed with the user 2026-09-26; replaces the old "Grep by default"
rule).** Pick the tool by the KIND of question:
- **Discovery & relationship questions → codebase-memory graph FIRST** (`search_graph` / `search_code`
  / `trace_path` / `get_code_snippet` — deferred tools, load via `ToolSearch`). This covers: finding the
  full set of files that make up an existing pattern you're about to mirror (e.g. "add a catalog like
  `SiteFeatureOption`"), "who calls this / what breaks if I change it", dependency paths between
  modules. One graph query replaces a grep→read chain here — the user's stated preference.
- **Exact location / literal-text lookups → `Grep`/`Glob`.** A known symbol's definition, a UI label or
  string (e.g. "Toplam Gelir"), a file name. Graph nodes carry verbose `fp`/`sp`/`bt` payloads, so for
  these grep is cheaper.
- **Never trust the graph blindly.** If it doesn't return a symbol you expect, `Grep` for it: if grep
  finds it, the index is stale (a long-running MCP process can stop persisting writes) — re-index with
  `index_repository(mode="full")`; if the symbol is still missing, `delete_project` + full re-index.
  Graph results LOCATE files; always `Read` the full files you will copy or edit (snippets aren't
  enough for byte-accurate mirroring).
- **No graph on this machine → Grep/Glob/Read only.** If codebase-memory isn't installed or the `MFP`
  project isn't indexed (`list_projects`), don't block on it — use the built-in tools.

## ECC reference rules

Installed from the ECC plugin (`~/.claude/rules/ecc/`) as static reference material — nothing
auto-loads these, consult them when working in the matching area:

- `~/.claude/rules/ecc/common/` — language-agnostic conventions (coding style, git workflow,
  testing, security, code review)
- `~/.claude/rules/ecc/typescript/` — TypeScript-specific patterns, security, testing (applies to
  all `*.ts` files)
- `~/.claude/rules/ecc/react/` — React-specific patterns, hooks discipline, security, testing
  (applies to all `*.tsx` files, i.e. everything under `src/components/` and `src/app/`)

Project skills mirrored from ECC into `.claude/skills/`: `prisma-patterns`, `react-patterns`,
`react-performance`, `motion-foundations`, `motion-patterns`, `database-migrations`, `ui-ux-pro-max`
(design intelligence) — these load automatically via the Skill tool like any other project skill.
