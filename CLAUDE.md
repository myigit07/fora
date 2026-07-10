# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

FORA (internally "Müşteri Finans Portalı" / MFP) is a multi-tenant SaaS finance portal for real
estate developers: tracking apartment sales, payment plans (taksit), collections (tahsilat), and
real-estate agent commissions. All UI text, labels, and validation messages are in Turkish.

## Commands

```bash
npm run dev              # start dev server (Next.js App Router)
npm run build             # production build
npm run start              # run production build
npm run lint               # next lint

npm run db:migrate         # prisma migrate dev (creates + applies a migration)
npm run db:seed            # prisma db seed -> runs prisma/seed.ts (tsx)
npm run db:studio          # prisma studio
```

There is no test runner configured in this repo (no `test` script, no test files). `playwright` is
a devDependency but not wired up to a script — do not assume a test suite exists.

`postinstall` runs `prisma generate` automatically after `npm install`.

## Architecture

**Stack**: Next.js 14 (App Router) + TypeScript, Prisma ORM (Prisma 7, driver-adapter mode) on
SQLite, NextAuth.js (credentials/JWT) for auth, Tailwind CSS v4 + shadcn/ui, `@react-pdf/renderer`
for PDFs, `xlsx` for Excel import/export, Recharts for charts, react-hook-form + zod for forms.

**Mutations are Server Actions, not API routes.** Each feature folder under
`src/app/(app)/.../actions.ts` (plus `src/app/admin/actions.ts`, `src/app/setup/actions.ts`)
exports `"use server"` functions that: call a guard (`requireUser`/`requireFinans` from
`src/lib/guards.ts`), `safeParse` input with a zod schema, scope every Prisma query by
`user.companyId`, mutate via `prisma.$transaction` when more than one write must be atomic, then
`revalidatePath(...)` the affected routes. Actions return `{ error }` or `{ success: true, ... }`
rather than throwing — callers branch on that shape. `src/app/api/**/route.ts` is only used where a
raw HTTP response is required (NextAuth callback handler, Excel template download, PDF download
endpoints) — do not add a route.ts for something a server action can do.

**Auth & multi-tenancy**:
- `src/lib/auth.ts` — NextAuth `CredentialsProvider`, JWT session strategy; email+bcrypt against
  `User.passwordHash`; `companyId` and `role` are copied onto the JWT/session in the callbacks.
- `src/lib/session.ts` (`getCurrentUser`) / `src/lib/guards.ts` (`requireUser`, `requireFinans`) —
  use these instead of calling `getServerSession` directly.
- `src/middleware.ts` — redirects unauthenticated requests to `/login`, restricts the `SATIS` role
  to `/musteri-fisi` (+ its PDF API route), and carves out `/admin` as a route with its own
  `ADMIN_SECRET` query-param gate (`timingSafeEqual`), completely outside the company/session model.
- There is no automatic tenant-scoping middleware for Prisma — **every query in every action must
  manually filter/verify `companyId`**. Follow the existing pattern in `satislar/actions.ts`
  (fetch by id, then check `row.companyId !== user.companyId`) for any new mutation.

**Folder layout** (`src/`):
- `app/(app)/` — authenticated app shell (sidebar layout): `satislar` (sales list/detail/new/edit/
  Excel import), `tanimlar` (settings: `projeler`, `daireler`, `emlakcilar`, `kullanicilar`,
  `firma-ayarlari`), `raporlar` (reports/charts, incl. `raporlar/aggregations.ts` for report data
  shaping and `raporlar/emlakcilar/[agentId]` drill-down).
- `app/login`, `app/setup` — public pages (`setup` bootstraps the first company+admin user).
- `app/musteri-fisi` — the restricted SATIS-role view (sales list + PDF download only).
- `app/admin` — standalone ops panel (per-company user management), gated by `ADMIN_SECRET`, not
  part of the tenant/session model.
- `app/api/` — the few real HTTP routes (NextAuth, PDF endpoints, Excel template).
- `lib/` — `prisma.ts` (singleton client using `@prisma/adapter-better-sqlite3`), `auth.ts`,
  `session.ts`, `guards.ts`, `format.ts` (`formatEUR` — Turkish `tr-TR` thousands format, `€ 460.000`
  style), `labels.ts` (Turkish enum-label maps), `installment-status.ts` (derives Ödendi/Bekliyor/
  Gecikmiş per installment via oldest-due-date-first waterfall against total collected — collections
  are not linked to specific installments), `tcmb.ts` (fetches/parses Turkish Central Bank forex XML
  for TRY/USD/GBP/RUB → EUR rates, walking back up to 7 days over weekends/holidays).
- `components/ui/` — shadcn/ui primitives; `components/layout/` — sidebar/header/mobile-nav shell.
- `generated/prisma/` — generated Prisma client output (do not hand-edit).

**Domain/pricing model** (see `prisma/schema.prisma`, and `computeSalePricing` in
`satislar/actions.ts` for the canonical calculation):
`sale_price = list_price - company_discount - agent_commission_discount`;
`commission_amount = sale_price * commission_rate` (rate is captured onto the `Sale` row at
creation time, not read live from `Agent`); `base_price = sale_price - commission_amount` (net to
developer). Extra works (`extra_works_amount_eur`) are tracked and collected entirely separately
from the main sale/installments. Collections support multi-currency input (EUR/TRY/USD/GBP/RUB)
with either a TCMB-sourced or manually entered exchange rate, converted to a EUR-equivalent for
storage.

## Database (Prisma / SQLite)

Enums: `Role` (YONETICI/FINANS/SATIS), `ApartmentStatus` (MUSAIT/SATILDI/REZERVE), `SaleStatus`
(AKTIF/IPTAL), `ExchangeRateType` (MERKEZ_BANKASI/MANUEL), `PaymentMethod` (BANKA/NAKIT).

| Model (table) | Key fields |
|---|---|
| `Company` (`companies`) | name, logoUrl |
| `User` (`users`) | companyId, name, email (unique), passwordHash, role, isActive |
| `Project` (`projects`) | companyId, name, description |
| `Apartment` (`apartments`) | projectId, unitNo (unique per project), floor, type, orientation, areaM2, status |
| `Customer` (`customers`) | companyId, name, nationality, phone, email, notes |
| `Agent` (`agents`) | companyId, name, firmName, phone, email |
| `Sale` (`sales`) | companyId, projectId, apartmentId, customerId, agentId?, salesRepId? (User w/ SATIS role), contractDate, listPriceEur, companyDiscountEur, agentCommissionDiscountEur, salePriceEur, commissionRate, commissionAmountEur, basePriceEur, extraWorksAmountEur, status, createdById |
| `Installment` (`installments`) | saleId, installmentNo, dueDate, amountEur |
| `Collection` (`collections`) | saleId, collectionDate, amountEur, originalAmount, originalCurrency, exchangeRateType, exchangeRate?, paymentMethod, notes |
| `ExtraWorksCollection` (`extra_works_collections`) | saleId, collectionDate, amountEur, originalAmount, originalCurrency, paymentMethod, notes |
| `CommissionPayment` (`commission_payments`) | saleId, agentId, paymentDate, amountEur, paymentMethod, notes |

All tables/fields are `@map`'ed to snake_case; Prisma model/field names in code stay camelCase.
Schema targets SQLite now but is deliberately kept portable for a future PostgreSQL migration —
avoid SQLite-only features in new migrations.

## Roles

- **YONETICI** (company owner): read-only everywhere, including commission data; no access to data
  entry forms.
- **FINANS** (finance team): full read/write access to everything, including commissions.
- **SATIS** (sales team): restricted to `/musteri-fisi` only — a simple sales list with a
  "Müşteri Fişi" (customer receipt) PDF download per row. Must never see commission data, and has
  no access to data entry, reports, or settings. Enforced in `src/middleware.ts`.

The generated Müşteri Fişi PDF itself must never include commission information, regardless of the
viewing role.

## Deployment

Deployed on Railway (`railway.json`): Nixpacks builder pinned to Node 20
(`NIXPACKS_NODE_VERSION`, also pinned via `.node-version`/`.nvmrc` — packages require Node 20+),
start command is `prisma migrate deploy && npm run start`, healthcheck on `/`. Database is SQLite
via `better-sqlite3` (see `prisma.config.ts` / `src/lib/prisma.ts`, `DATABASE_URL` defaults to
`file:./prisma/dev.db`). Required env vars: `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`,
`ADMIN_SECRET` (see `.env.example`).

## Conventions

- Server actions return `{ error: string }` or `{ success: true, ... }` — never throw across the
  action boundary; catch and convert to the error shape with a Turkish message.
- Validate all action input with a zod schema (colocated per feature, e.g. `sale-schema.ts`) via
  `safeParse`, surfacing `parsed.error.issues[0]?.message` as the error string.
- Every cross-entity reference in an action (project/apartment/customer/agent/salesRep ids) is
  re-verified server-side against `companyId` before use — never trust ids from the client beyond
  existence + tenant checks.
- Money is stored/passed as EUR-denominated `Decimal`; format for display with `formatEUR` from
  `src/lib/format.ts` (never hand-roll `Intl.NumberFormat` calls elsewhere).
- Enum values stay as Turkish-domain constants (e.g. `YONETICI`, `MUSAIT`, `GECIKMIS`) and are
  translated to display labels only through the `*_LABELS` maps in `src/lib/labels.ts` /
  `installment-status.ts` — don't inline Turkish strings for enum values in components.
- Path aliases: `@/*` maps to `src/*` (see `tsconfig.json`).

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
`react-performance`, `motion-foundations`, `motion-patterns`, `database-migrations` — these load
automatically via the Skill tool like any other project skill.
