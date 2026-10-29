# CLAUDE.md

Guidance for Claude Code in this repository. Keep it SHORT (hard ceiling 30k chars) — see
"CLAUDE.md maintenance" at the end.

## Project

FORA (internally "Müşteri Finans Portalı" / MFP) is a multi-tenant SaaS finance portal for real
estate developers: apartment sales, payment plans (taksit), collections (tahsilat) and agent
commissions. All UI text, labels, validation messages and commit messages are in Turkish.

**Always respond to the user in Turkish in this project**, regardless of the prompt's language.

## Commands

```bash
npm run dev                # next dev --webpack (predev cleans; dev:turbo = Turbopack, avoid — worker fork-bomb)
npm run build / start / lint   # lint = eslint . (ESLint 9 flat config)
npm run db:migrate         # prisma migrate dev — read "Staging DB — safety rules" first
npm run db:seed            # FORBIDDEN on the staging DB (wipes every table); needs SEED_PASSWORD, refuses non-localhost DBs
npm run db:studio
npm run hooks:install      # install scripts/hooks/post-commit into .git/hooks
npm run reconcile:reports  # read-only: SQL totals = Genel Bakış = report rows (to the cent)
npm run smoke:docx         # docxtemplater smoke test
npm run generate:favicon
# Pure tsx + node:assert tests (non-zero exit on failure):
npm run test:contract | test:pricing | test:money | test:payments | test:contract-rate | test:tcmb | test:dates | test:content-disposition | test:apartment-status | test:currency-change | test:ownership | test:phone | test:commission-payments
npm run test:permissions | test:guard-coverage   # role × key matrix; every action/route/page guarded (see Roles)
npm run test:login-hardening   # callbackUrl, client IP, password policy, login buckets (docs/architecture/auth.md)
npm run test:xlsx-safety       # untrusted .xlsx reader: bombs, forged <dimension>, row caps, __proto__
npm run test:pdf-limits        # image header checks, logo re-encode, render semaphore, report budget
npm run test:whatsapp-access   # WhatsApp number ↔ user access rules (active, same company, not SATIS), hourly limit
npm run test:action-error      # client error text: UserError verbatim, else generic + reference code (log: code + errorSummary)
npm run test:csp               # app CSP builder: nonce + strict-dynamic, no unsafe-inline scripts, R2 img hosts
npm run test:origin-auth       # Cloudflare origin lockdown: secret on/off, header compare, /api/health exempt
npm run test:pdf-text     # renders the 5 PDF types, asserts text via pdftotext (needs pdftotext on PATH)
```

No test framework (no jest/vitest, no `test` script); `playwright` is installed but not wired.
`postinstall` runs `prisma generate`. `scripts/seed-yigit.ts` is an ad-hoc seed (not wired).

## Stack

Next.js 16 App Router + React 19 + TypeScript (use modern RSC patterns; no Pages Router / Next 14
idioms). Prisma 7 (driver adapter `@prisma/adapter-pg`) on PostgreSQL. NextAuth v4 (credentials/JWT).
Tailwind v4 + shadcn/ui (Radix + `@base-ui/react`). `@react-pdf/renderer` (PDF), `xlsx` (Excel),
`docxtemplater` + `pizzip` + `docxtemplater-image-module-free` (Word contracts, `src/lib/contract/fill.ts`),
Recharts, react-hook-form + zod v4. `@anthropic-ai/sdk` + `twilio` (WhatsApp assistant).
framer-motion, three/vanta/threejs-components, tsparticles, next-themes, nprogress, sonner.

## Core architecture rules

- **Mutations are Server Actions**, not API routes. A feature's `actions.ts` (`"use server"`):
  guard (`requirePermission(key)`, see Roles) → zod `safeParse` (surface `parsed.error.issues[0]?.message`)
  → every Prisma query scoped by `user.companyId` → `prisma.$transaction` when >1 write must be
  atomic → `revalidatePath`. Return `{ error }` or `{ success: true, ... }` — never throw across the
  boundary. **Never return `e.message`:** a deliberate user-facing message is a `UserError`
  (`src/lib/user-error.ts`, pure — lib code like `money`/`contract-rate`/guards throws it); every
  catch returns `actionErrorMessage(e, "<file>:<fn>")` (`src/lib/action-error.ts`): UserError text
  verbatim, anything else → "Bir hata oluştu (kod: XXXXXX)…" + the same code logged with errorSummary. `src/app/api/**/route.ts` only where raw HTTP is required (NextAuth, Twilio webhook,
  Excel/PDF downloads, `/api/health`).
- **Multi-tenancy is manual.** No automatic scoping layer: every query filters/verifies `companyId`;
  re-verify every client-supplied id (project/apartment/customer/agent/user) against the company
  (pattern: fetch by id, then `row.companyId !== user.companyId` → error).
- **Auth** (details: `docs/architecture/auth.md`): use `getCurrentUser` (`src/lib/session.ts`) and
  the guards in `src/lib/guards.ts` — never `getServerSession` directly. `getCurrentUser` re-reads the
  user from the DB on every call (null if missing/inactive → deactivation is immediate) and, in the
  same query, enforces session revocation: 12 h absolute lifetime (`authTime`), `sessionVersion`
  (password change / deactivation / admin "Tüm oturumları sonlandır" end every device) and the
  per-device logout `sid` (`src/lib/session-policy.ts`).
  `requireUserPage()` / `requirePermissionPage()` only in pages, never in a `"use server"` action.
  Authoritative access control is per page/action/route (DB-verified role); middleware is
  defense-in-depth; **render-gating is not access control** — every action re-checks its permission
  key server-side.
- **Middleware is `src/proxy.ts`** (Next 16 name; there is no `middleware.ts`): JWT-shape gate only
  via `getToken`. **It must never import Prisma** or anything with native modules /
  `import.meta.url` (Turbopack bundling crash; no DB at the edge). `/admin*`, `/api/admin*`,
  `/api/health` pass through. It also redirects a role away from pages it can't open
  (`pagePermissionFor` from the pure `src/lib/permissions.ts`) — an early bounce only.
- **`/admin`** is an ops panel outside the session model, gated by a signed HttpOnly cookie from a
  POST login with `ADMIN_SECRET` (`src/lib/admin-session.ts`). **All user management lives there**:
  users are created only in `/admin` (no in-app user creation, no Kullanıcılar page, no passive
  login-less users, no public `/setup`). Catalogs and WhatsApp numbers are also admin-only.
  Details: `.claude/rules/admin.md`.
- **Audit** (`createAuditLog`, `src/lib/audit-log.ts`) and **WhatsApp notify**
  (`sendWhatsAppNotification`) are best-effort and **never throw**; call them from mutating actions
  like `satislar/actions.ts` does (helpers: `toAuditJson`, `toAuditJsonWithCurrency`,
  `getSaleAuditLabel`). Never put secrets (`passwordHash`) into `oldValues`/`newValues`. Every
  export/PDF route writes ONE `EXPORT` row and every sensitive-file open ONE `DOWNLOAD` row via
  `auditDataAccess` (`src/lib/audit-access.ts`: kind, row count/scope, masked IP — never content,
  free-text filters only as "set"); never audit page renders.
  `audit_logs.ip_address` keeps the full IP for 12 months, then is masked in place
  (`src/lib/audit-retention.ts`, run from `createAuditLog` at most once a day per process).
- **Uploads** go to private Cloudflare R2 (`src/lib/storage/`): persist object keys, serve via
  presigned URLs, validate by magic bytes (not declared MIME). Sensitive files (passport, generated /
  signed contracts, imza sirküleri) are NEVER presigned on a page: link `sensitiveFileLink`
  (`src/lib/file-links.ts`) → `api/dosyalar/[tur]/[id]` (permission + tenant check, audit, 60 s URL). Server Actions body limit is 12 MB
  (> 10 MB max upload). Details: `.claude/rules/storage.md`.

## Folder map (`src/`)

| Path | What | Detail rules |
|---|---|---|
| `app/(app)/satislar` | "Satış Sözleşmeleri" list, creation wizard (`/satislar/yeni`), Excel import, single-sale edit `[id]/duzenle`. `[id]/` has NO page (404) — it holds shared modules (`SaleCard`, dialogs, actions) | `.claude/rules/satislar-sozlesmeler.md` |
| `app/(app)/sozlesmeler/[id]` | **Sözleşme Kartı** — primary detail surface for a contract (every sale link points here) | same |
| `app/(app)/raporlar` | 5 report routes + agent drill-down; `app/(app)/page.tsx` = Genel Bakış dashboard | `.claude/rules/raporlar.md` |
| `app/(app)/tanimlar` | Müşteri / Proje / Daire / Acente / Firma Kartı; `log-kayitlari` audit viewer | `.claude/rules/tanimlar.md` |
| `app/admin` | ops panel, companies, users, 7 catalogs | `.claude/rules/admin.md` |
| `app/musteri-fisi` | contract list + Müşteri Fişi PDF (`contract.musteriFisi`, all roles; not in the menu) | — |
| `app/login`, `app/hakkinda` | `/login` is the only public page; `/hakkinda` needs a session (proxy redirects to `/login`). Both wrapped in `.legacy-theme` (old dark look; scope at the end of `src/app/globals.css`) — do NOT apply the design-v2 tokens unless a redesign is requested. The `hakkinda` CSP `eval` warning comes from dead three.js `ScriptableNode` code — harmless; don't "fix" it. Login keeps `VantaNetBackground` | — |
| `app/api` | NextAuth, `whatsapp`, `health`, Excel templates/exports, `sozlesmeler/[id]/musteri-fisi` (the ONLY Müşteri Fişi PDF), Acente Fişi, list PDFs, `raporlar/export-pdf` | per area |
| `lib/` | shared logic — key single sources listed under "Domain invariants" | per area |
| `lib/money`, `tcmb*`, `payments.ts`, `contract-rate.ts`, `date-range.ts` | multi-currency + FX + calendar days | `.claude/rules/money-currency.md` |
| `lib/whatsapp-*` | WhatsApp assistant + notifications | `.claude/rules/whatsapp.md` |
| `components/ui`, `components/layout`, `components/` | shadcn + custom animated components (`neon-flow` = hakkinda `TubesBackground`); sidebar/header shell, `nav-items.ts` (`permission` key hides items, `navItemsFor`), global header search; root: `quick-sale-dialog`, `quick-collection-dialog`, `audit-log-changes` | — |
| `hooks/` | `useIsMobile` (`matchMedia(max-width:767px)`; e.g. no Combobox auto-focus on mobile), `useKeyboardAwareDialogScroll` (scrolls the focused field in `data-keyboard-aware` dialogs above the on-screen keyboard) | — |
| `lib/motion.ts`, `types/` | shared framer-motion tokens; `next-auth.d.ts` session/JWT augmentation, `vanta.d.ts` | — |
| `generated/prisma/` | generated client — never hand-edit | — |
| `prisma/` | schema + migrations | `.claude/rules/prisma-schema.md` |

## Domain invariants (always apply)

- **Contract ⟶ Sale (v2).** Every sale is wrapped in a `Contract` (1 contract = 1..N daire Sales).
  Buyers are ONE uniform contract-level list (`ContractCustomer`) — no per-daire buyers, no
  user-facing "primary"; resolve via `customerIsBuyer` / `saleBuyerNames`. Satış Temsilcileri are
  contract-level (İlk = immutable, Güncel = editable, ≥1, any user role).
- **Payment mode:** DAIRE_BAZLI = per-Sale installments/collections; **ORTAK** = one shared plan on
  the Contract (`contractId` set, `saleId` null), same-project only, locked once installments exist.
  **Never write a per-Sale collection for an ORTAK contract** (`createCollection` rejects it; every
  quick-collection UI routes ORTAK to `createContractCollection`).
- **Cancellation:** only `cancelContract` (whole contract, irreversible, ledgers preserved, apartments
  freed). `Contract.cancelledAt != null` is the sole lock — every mutation must guard with
  `isContractCancelled` (`src/lib/contract/cancellation.ts`); the only exception is adding a
  Sözleşme Notu. No per-Sale cancel.
- **Pricing single source `src/lib/contract/pricing.ts`.** Satış Fiyatı and Komisyon are MANUAL;
  Baz / Brüt-Net İndirim / oran are derived on read, never stored as columns; multi-sale ratios come
  from totals (`aggregatePricing`), never from averaging per-sale ratios. Planner: `contract/plan.ts`.
- **Commission is gated on `salesChannel === "ACENTE_ILE"`** everywhere (entry, display, reports,
  Acente Kartı, Acente Fişi) — never on `agentId` presence. Direct channels → commission 0.
  `distributeByPriceRatio` is used ONLY for the negotiated-commission split.
- **The Müşteri Fişi PDF never contains commission** (document-level invariant, all roles).
- **FIFO taksit status** comes only from `computeInstallmentAllocations`
  (`src/lib/installment-status.ts`); overdue = remaining balance of overdue installments.
- **Multi-currency:** one currency per contract with a LOCKED rate. Realized amounts → EUR at the
  day's rate; unrealized → contract rate; tahsilat %/kalan/FIFO in contract currency.
  **Reports and Genel Bakış never sum raw amounts** — EUR conversion happens only in
  `loadSalesForReports` (`src/lib/reports/sales-for-reports.ts`); ORTAK figures are distributed per
  daire via `buildOrtakLedgers` (display only, never persisted). `Collection.exchangeRate` is stored
  foreign→EUR — never change that direction; convert to "1 EUR = X" only at display/input.
- **Calendar days are Europe/Istanbul** (`src/lib/date-range.ts`, `istanbulDateKey`). Never use
  `new Date("YYYY-MM-DD")` for filters or `getDate()`/`getFullYear()` for rate dates.
- **Apartment status shown is derived** from active-sale existence (`deriveDisplayStatus`); only
  MUSAIT/REZERVE are hand-set. REZERVE daireler remain sellable. At most ONE AKTIF sale per apartment
  (partial unique index + in-tx `lockApartmentsForActiveSale`; see `satislar-sozlesmeler.md`).
- **Catalogs** (7, company-scoped) are never deleted, only deactivated; dropdowns use `withCurrent`.
  New companies get defaults from `src/lib/catalog-provisioning.ts`.
- **Append-only history tables:** CustomerNote / ApartmentNote / AgentNote / ContractNote,
  ContractSalesRepHistory, GeneratedContract, SignedContractUpload — edits insert rows, never
  overwrite; notes have no edit/delete for any role. `ContractNote` is the contract-level "Sözleşme
  Notu" (Sözleşme Kartı; allowed on cancelled contracts). `Sale.notes` is the separate "Satış Notu":
  entered in the wizard's Notlar step, shown read-only on the Satış Kartı, changed only via
  `sale.edit`.
- **Terminology:** UI says **"Acente"** (never "Emlakçı"); code keeps `Agent`/`emlakcilar`/`agent*`.

## Roles

**One central map: `src/lib/permissions.ts`** — one permission key per action, the allowed roles per
key, `can(role, key | key[])` (a list = any key suffices), `homeFor(role)` and the page→key list used
by the proxy. Pure module (type-only Prisma import) → safe in client components and the edge.
Never write a role comparison by hand (`role === "FINANS"`, `["SATIS"].includes(role)`, nav
`roles: [...]`); add or reuse a key instead.

- **Server (authoritative), `src/lib/guards.ts`:** every exported `"use server"` function calls
  `requirePermission(key)` (throws "Bu işlem için yetkiniz yok." → the action's catch returns
  `{ error }`, nothing written); pages call `requirePermissionPage(key)` BEFORE loading data
  (no permission → redirect to `homeFor(role)`); API routes call `checkPermissionRoute(key)` (401/403).
  Data a role may not act on is not even queried (e.g. `getContractEditData` loads the apartment
  section only when `can(role, "contract.manage")`).
- **UI:** `can(user.role, key)` computed in the server page, passed down as `canX` props (one flag
  per action: write / delete / import / note / payment / Word …). Hiding is cosmetic only.
- **Matrix (summary):**
  - **FINANS** — every key (full read/write, incl. Excel import, Hızlı Tahsilat, Firma Bilgileri).
  - **YONETICI** — views everything (Genel Bakış, Raporlar, Log, Firma Bilgileri, cards, contracts),
    exports/downloads, and **its only write is `note.add`**. No sale creation, no signed-contract
    upload, no payments, no definitions.
  - **SATIS** — lands on `/satislar`. Sees contracts, Müşteri/Proje/Daire/Acente cards (Komisyon,
    Baz Fiyat, IBAN by design — no field-level hiding). May create sales with every field
    (`sale.create`; incl. Komisyon, taksit, masraf), afterwards only buyers/ownership + Daire
    Özellikleri (`contract.buyersFeatures.edit`), Word (`contract.word.generate`), signed upload,
    customer write, notes. No Genel Bakış, Raporlar (incl. Acente detay), Log, Firma Bilgileri,
    payments, price/rate/currency/cancel edits, definitions writes, quick "Yeni Acente".
- **Tests:** `npm run test:permissions` checks the map against a hand-written role × key fixture of
  the approved matrix; `npm run test:guard-coverage` fails if any server action / route handler / app
  page lacks its guard (admin uses `hasAdminSession`, public routes are listed) or if a hand-written
  role comparison appears outside `permissions.ts`, `app/admin/**` and `lib/whatsapp-access.ts`.
- **Temsilci pickers** list the company's active users (any role). Users are created only in `/admin`.
- WhatsApp numbers (`WhatsAppAuthorization`) belong to a user of the same company; the bot serves a
  number only while that user is active and NOT SATIS (status/role read live,
  `src/lib/whatsapp-access.ts`) — deactivating the user cuts WhatsApp access at once.

## Deployment

- **Railway**, Nixpacks. **Node 24 is pinned** everywhere: `engines.node` `24.x` (what Nixpacks reads;
  `NIXPACKS_NODE_VERSION` is unset), `.nvmrc` and `.node-version` (24). Test scripts need Node 24
  (`module.registerHooks` in `scripts/server-only-shim.mjs`). Start:
  `prisma migrate deploy && npm run start`. **Healthcheck must stay on `/api/health`**
  (`src/app/api/health/route.ts`, unauthenticated 200) — `/` redirects to `/login` (307) and the
  probe then kills the container (full 502 outage).
- **Branches:** `staging` branch → staging service + staging Postgres; `master` → production +
  separate production Postgres. Daily work goes to `staging`; merge `staging` → `master` to release.
  **Never push day-to-day work directly to `master`.**
- **Domains** (details, DNS, e-mail: `docs/dev/domains.md`): the app (production) is served only at
  `https://app.forapp.online`; `https://forapp.online` (+ `www` → 301) is the **marketing site** — a
  separate repo/service (`myigit07/fora-site`, Railway `fora-site`), which 301-redirects old
  `forapp.online/login*` links to the app. Staging: `https://fora-staging.up.railway.app`.
  Production `NEXTAUTH_URL=https://app.forapp.online`. **`NEXTAUTH_URL` must be a plain URL** — a
  pasted markdown link makes NextAuth v4 `assertConfig` throw `Invalid URL` on every auth call (full
  outage). The WhatsApp webhook signature is validated against `${NEXTAUTH_URL}/api/whatsapp`.
- **The app must never be indexable:** `src/app/robots.ts` (`Disallow: /`), `X-Robots-Tag: noindex,
  nofollow` on every response (`next.config.mjs`), `robots` meta in the root layout; `/robots.txt` is a
  public path in `src/proxy.ts`. Never remove any of the three.
- **`TZ=Europe/Istanbul`** is set on staging and production (dates are stored as Turkish local
  midnight) — never remove it.
- **Env vars** (`.env.example`): `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `ADMIN_SECRET`,
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`,
  `ANTHROPIC_API_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`, `TZ`, optional `ORIGIN_AUTH_SECRET`.
- **Origin lockdown** (`src/lib/origin-auth.ts`, `npm run test:origin-auth`): app.forapp.online is behind
  the Cloudflare proxy. When `ORIGIN_AUTH_SECRET` is set, `src/proxy.ts` answers 403 to any request
  without `X-Origin-Auth: <secret>` (added by a Cloudflare Transform Rule) — i.e. traffic that hit
  Railway directly. Unset/blank = OFF. `/api/health` is always exempt (Railway's deploy healthcheck
  doesn't come through Cloudflare); `_next/static` etc. are outside the proxy matcher (public build
  files). Enable order: Cloudflare rule FIRST, then the Railway variable — the reverse 403s everything.
- Static security headers in `next.config.mjs` (`X-Frame-Options: DENY`, `nosniff`, HSTS,
  Referrer-Policy, Permissions-Policy, `poweredByHeader: false`). **CSP is per request in
  `src/proxy.ts`** (`src/lib/csp.ts`, `npm run test:csp`): nonce + `'strict-dynamic'` script-src (no
  `'unsafe-inline'`; `'unsafe-eval'` dev-only), img-src `'self' data: blob:` + the R2 host. Every inline
  `<script>` needs `nonce={await getCspNonce()}` (`src/lib/csp-nonce.ts`). style-src keeps
  `'unsafe-inline'` (style attributes). Enforced (`CSP_MODE` in `proxy.ts`; set it to `report-only`
  to trial a policy change on staging first), incl. `upgrade-insecure-requests`; there is no CSP in
  `next.config.mjs`. A new external host (image, script, API) must be added in `csp.ts`. zod runs `jitless`
  (`components/zod-jitless.tsx`) so it never probes `new Function`. Config: Railway service settings
  (no `railway.json`), `prisma.config.ts`.
- **One development machine** (holds `C:\MFP`); other computers connect via Chrome Remote Desktop.
  `C:\MFP-ESKI` is an old copy — never treat it as a live checkout. Commit/push only with the user's
  approval.

### Staging DB — safety rules (every session)

Local dev uses the **same staging Postgres as the deployed staging site** (URL in gitignored `.env`;
connection procedure: `docs/dev/staging-db-connect.md`). Normal UI writes are fine.

- **Never run `npm run db:seed` / `prisma db seed`** — it `deleteMany()`s every table.
- **Never run `prisma migrate reset`, `prisma db push --force-reset`, or accept a "reset the
  database?" prompt.** If `migrate dev` reports drift, STOP and ask the user.
- **Migration discipline:** only create/apply a migration when it will be committed and pushed to
  `staging` in the same session — the deployed staging site keeps running OLD code against the
  migrated DB until then (drops/renames break it). Never edit or delete an applied migration folder.
- **Write-mode scripts** in `scripts/` (`--apply` repairs, `seed-yigit.ts`, `f3-reseed-contracts.ts`)
  only with the user's explicit go-ahead; prefer dry-run.
- **`Postgres-EU-prod` is the PRODUCTION database** (staging: `Postgres-EU`) — never put its URL in a local `.env`, never touch it.

## Conventions

- **Money:** amounts are in the **contract currency**. Format with `formatMoney(amount, currency)`
  (`src/lib/money`), `MoneyWithEur` / `EurWithContract` (`components/ui/money.tsx`) or
  `formatMoneyPairText` (PDF); `formatEUR` (`src/lib/format.ts`) for EUR-only figures. Never
  hand-roll `Intl.NumberFormat`.
- **Objects spread into Prisma `data`/`select`/`where` must be typed from Prisma** (e.g.
  `Pick<Prisma.SaleUncheckedUpdateInput, …>`) — TS doesn't excess-property-check spreads, so stale
  keys only fail at runtime ("Unknown argument").
- **List filters are never in the URL.** They live in sessionStorage via
  `src/lib/list-filter-storage.ts` (cleared by `clearAllListFilters()` on sign-out). Server-filtered
  lists fetch through a server action; while restoring, `[data-list-results]` is hidden and
  `[data-list-skeleton]` shown (`listRestoreScript`); stale saved values are dropped silently.
- **Enum values** stay Turkish-domain constants (`YONETICI`, `MUSAIT`, `GECIKMIS`) and are displayed
  only through the `*_LABELS` maps (`src/lib/labels.ts`, `installment-status.ts`).
- **PDF routes** must `await ensurePdfFontsReady()` (`src/lib/pdf/fonts.ts`) before `renderToBuffer`:
  fontkit's process-wide glyph cache otherwise drops letters (S/G/F/N…) depending on render order.
  Never reset the font cache per render (not concurrency-safe). Check with `npm run test:pdf-text`.
  Every render runs inside `withPdfRenderSlot` (`src/lib/pdf/render-slot.ts`, 2 concurrent, else 503);
  the company logo comes only from `loadCompanyLogo` (`src/lib/pdf/company-logo.ts`); any other image is
  header-checked with `imageSizeError` (`src/lib/image-size.ts`) BEFORE decode (png-js/sharp allocate
  width × height × 4). Rendering blocks the event loop — keep `REPORT_PDF_LIMITS` budgets
  (`npm run test:pdf-limits`).
  Never set a RELATIVE `lineHeight` on a Page (or any ancestor of a `fixed` element): @react-pdf
  4.5.1 re-resolves it per page, so `fixed` footers / `render` page numbers vanish and long documents
  crash ("unsupported number") — put an absolute `lineHeight` on the text styles instead
  (`TEXT_LH` in `report-pdf-document.tsx`). `test:pdf-text` renders > 12-page variants.
  Uppercase PDF text only via `trUp` (`src/lib/pdf/text.ts`, tr-TR) — never `textTransform: "uppercase"`
  (locale-less: "Fiyat" → "FIYAT" instead of "FİYAT").
- **Untrusted bytes:** validate uploads by content signature (examples: logo in
  `firma-ayarlari/actions.ts`); sanitize Excel cells against formula injection
  (`src/lib/excel/sanitize-cell.ts`). Uploaded `.xlsx` is parsed ONLY via `readXlsxSheetsSafely`
  (`src/lib/excel/safe-xlsx.ts`: zip signature, 50 MB decompressed cap, per-sheet row caps, killable
  worker with timeout + heap limit, null-prototype rows) — never `XLSX.read` on the main thread.
  A `.docx` template is checked with `docxZipError` (`src/lib/zip-safety.ts`: real inflated size
  ≤ 50 MB, ≤ 1000 entries) on upload AND in `fillContractTemplate` before pizzip opens it.
  `xlsx` is the official SheetJS 0.20.3 tarball vendored at `vendor/xlsx-0.20.3.tgz` (`file:` dependency,
  same sha512 as cdn.sheetjs.com; builds never hit the CDN). Upgrade = replace the tgz + `npm install`.
- **Secret-holding modules start with `import "server-only"`** (`prisma`, `storage/r2-client`, `auth`,
  `session`, `admin-*`, `whatsapp-ai/notify/welcome`): a client import fails the build. tsx scripts
  run with `--import ./scripts/server-only-shim.mjs` (already in every npm script and the Prisma seed)
  — use it for any new script that reaches these modules.
- **Server logs carry no personal data** (Railway logs live in the US): never pass phone numbers,
  e-mails, message bodies or raw error objects/messages to `console.*` — use `maskPhone` /
  `errorSummary` (name + code only) from `src/lib/log-safe.ts`.
- Text filters use `contains` + `mode: "insensitive"`; Turkish collation order differences are
  cosmetic — don't add per-query collation.
- Path alias `@/*` → `src/*`.
- **Porting a visual component from a reference:** use the reference's exact hardcoded colors (e.g.
  `#FF057A` / `#0883FF`), NOT the app's theme tokens (`--primary`, `--chart-*`, …) — unless the user
  asks or the reference itself uses theme colors.
- **Git:** stage files explicitly by path — never `git add .` / `git add -A` (untracked tooling files
  like `.agents/`, `skills-lock.json` would leak). Commit/push only with approval.

## Code search — graph or grep?

- **Discovery/relationship questions → codebase-memory graph first** (`search_graph`,
  `search_code`, `trace_path`, `get_code_snippet`; deferred tools via `ToolSearch`): finding every
  file of a pattern to mirror, callers/impact, dependency paths.
- **Exact location / literal text → `Grep`/`Glob`.**
- Never trust the graph blindly: if grep finds a symbol the graph lacks, re-index
  (`index_repository(mode="full")`); still missing → `delete_project` + full re-index. Always `Read`
  full files you copy or edit. No graph on the machine (or `MFP` absent from `list_projects`) →
  built-in tools only. The post-commit hook refreshes the graph automatically
  (`docs/dev/claude-tooling.md`).

## Reference files (read when relevant — not auto-loaded unless noted)

- `.claude/rules/*.md` — **auto-loaded** when matching files are touched (frontmatter `paths:`):
  `satislar-sozlesmeler`, `money-currency`, `raporlar`, `tanimlar`, `admin`, `storage`, `whatsapp`,
  `prisma-schema`.
- `docs/sozlesme-sablonu-etiketleri.md` — Word contract tag vocabulary + fill-engine notes.
- `docs/architecture/auth.md` — NextAuth/rate-limit/proxy details.
- `docs/architecture/accepted-risks.md` — security risks accepted on purpose (what / why / date / what would change it).
- `docs/dev/staging-db-connect.md` — connecting the dev machine to the staging DB.
- `docs/dev/domains.md` — domain layout (site vs app), Cloudflare DNS records, `info@` e-mail routing.
- `docs/dev/claude-tooling.md` — codebase-memory hook, ECC reference rules.
- `docs/backlog.md` — agreed-but-not-started work.

## CLAUDE.md maintenance

- **Update in place.** Never append history, changelogs or "what we did" notes — git log covers that.
- **Where:** area-specific detail → the matching `.claude/rules/*.md` (path-scoped) or `docs/*.md`.
  CLAUDE.md keeps only always-needed rules, commands and critical pitfalls.
- **Reference `docs/` with plain-text pointers**, never `@import`s.
- **Stay under 30k chars** (`scripts/hooks/post-commit` warns above that). If a change would exceed
  it, move content to rules/docs first.
- **Stale rule?** When a feature change makes an existing rule stale, fix or delete it — never add a
  contradicting one.
- **New `.claude/rules` files need picomatch-safe `paths:`**: use `?` for `( ) [ ]` in route folders
  (`src/app/?app?/satislar/?id?/…`, not `(app)` / `[id]`, which match nothing).
