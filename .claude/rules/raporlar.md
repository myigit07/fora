---
paths:
  - "src/app/?app?/raporlar/**"
  - "src/app/?app?/page.tsx"
  - "src/app/?app?/dashboard-client.tsx"
  - "src/app/api/raporlar/**"
  - "src/lib/reports/**"
  - "src/lib/pdf/report-pdf-*"
  - "src/lib/agent-commissions.ts"
  - "src/lib/contract/ortak-report-*"
---

# Raporlar & Genel Bakış

Update IN PLACE; no phase history.

## Access
- Genel Bakış `dashboard.view`, the five reports + Acente detay raporu `reports.view`, PDF/Excel
  export `reports.export` — **YONETICI and FINANS only; SATIS has no access** (no menu item, page
  redirects to `/satislar` before any query, `POST /api/raporlar/export-pdf` → 403). The only link
  to the Acente detay raporu is inside the Acente & Komisyon report (not on the Acente Kartı).
- Pages call `requirePermissionPage` themselves; `getReportSales` guards again at the data layer.

## Routes
- **Five routes** (sidebar parent "Raporlar"; bare `raporlar/` redirects to `raporlar/satis`):
  `satis`, `tahsilat-alacak`, `acente-komisyon`, `gerceklesen-tahsilat`, `satis-ekibi`.
- **Shared pieces:** shell `report-page.tsx`; each lazy-loads its recharts tab via `report-view.tsx`.
- **Data shaping:** `raporlar/aggregations.ts` (also used by the WhatsApp bot).
- **Drill-down:** `raporlar/emlakcilar/[agentId]`.
- **Dashboard:** `app/(app)/page.tsx` = **Genel Bakış**.

## Data loader — single source `src/lib/reports/sales-for-reports.ts`
- `loadSalesForReports(companyId, where = {status:"AKTIF"})` → `SaleForReports[]` (type re-exported by
  `aggregations.ts`). It feeds reports, dashboard, WhatsApp, `agent-commissions.ts` and the Acente
  Fişi.
- **EUR conversion happens ONLY here**; `aggregations.ts` only sums EUR fields.
- **Per sale:**
  - Prices `…Eur` at the contract rate. `salePriceEur` comes from `contractEurShares`: daire shares sum
    to the contract EUR total to the cent, weighted by ALL daires incl. cancelled.
  - Installments + `collectedContract` stay in the contract currency (FIFO/overdue run there, then
    `toEur`).
  - `collectedEur` = realized EUR (Σ `amountEur`) → "Tahsil Edilen".
  - `fxDiffEur` = realized − at-contract-rate → **Kur Farkı**.
  - `remainingEur` = `salePriceEur − collectedAtContractRateEur`.
- **Identity to the cent:** Satış = Tahsil Edilen − Kur Farkı + Kalan. Commission mirrors it
  (`commissionPaidEur` / `commissionRemainingEur` / `commissionFxDiffEur`).
- **Tahsilat %** = at-contract-rate / salePriceEur (fx-neutral).
- **UI:**
  - Genel Bakış "Tahsil Edilen" card shows a green/red Kur Farkı line + footnote "Kalan tutarlar
    sözleşme kuruyla EUR'ya çevrilir."
  - Tahsilat & Alacak and Acente & Komisyon have a Kur Farkı column (screen/PDF/Excel).
- **Reconciliation (read-only):** `npm run reconcile:reports` — independent SQL = Genel Bakış =
  report-row sums.

## ORTAK in reports
- ORTAK ledgers live on the Contract (`saleId` NULL), so per-Sale reads would show €0.
- `buildOrtakLedgers` (`contract/ortak-report-ledgers.ts`) → `distributeOrtakContract`
  (`contract/ortak-report-distribution.ts`) splits contract-level `totalCollected` and every shared
  installment (due dates kept) per daire by sale-price ratio, cent-exact. This is display only, never
  persisted, and uses the same semantics as the Sözleşme Kartı "Daire Bazlı Tahsilat (Tahmini)" card.
- Distributed `totalCollected` comes from `contractAmount`; raw events carry the real `amountEur`.
- **Exception:** raw collection EVENTS are not split. An ORTAK collection attaches to the
  representative daire (lowest unit no) with full amount/date and an `ortak:{unitNosLabel,
  contractNumber}` tag. It renders as ONE "Dxx, Dyy (Ortak) · Sözleşme No" row in Gerçekleşen /
  Son Tahsilatlar; its overdue badge shows the contract-total overdue.
- `ortakShares(contractSales, total)` gives cent-exact daire shares (weight = all daires); used by the
  Satış Sözleşmeleri list and Daire Kartı.
- The Acente Fişi route reads ORTAK sales through `buildOrtakLedgers` too.

## Commission consistency
- Every commission total is gated on `salesChannel === "ACENTE_ILE"`: `computePerAgentSummary`,
  `computeDashboardTotals`, `computePerProjectCommission`, `getAgentSalesWithCommission`
  (`src/lib/agent-commissions.ts`, AKTIF + ACENTE_ILE) and the Acente Fişi.
- A stray `agentId` on a direct/legacy sale never leaks commission. Acente Kartı = Acente & Komisyon
  raporu, 0 drift.

## Per-report specifics
- **Satış Raporları:** 4 cards stacked full-width, chart beside list inside each card. **Son Yapılan
  Satışlar** = one row per contract, multi-daire joined "D23, D38", newest `contractDate` first, 15 +
  "Devamını Gör".
- **Tahsilat & Alacak → Tahsilat Vadesi Geçmiş:**
  - Görünüm toggle: **Sözleşme Bazlı** (default, `computeOverdueContracts`, one row per contract,
    Sözleşme No links to the card) vs **Daire/Müşteri Bazlı** (`computeOverdueCustomers`). Both sum to
    the same total.
  - Müşteri Adı / Daire No contains-filters; 15 rows + "Devamını Gör".
  - The other report routes stay per-apartment/project/agent/rep deliberately.
- **Acente & Komisyon:**
  - Acente Bazlı Komisyon Özeti (no "Daire Tipleri" column).
  - **Proje Bazlı Komisyon Özeti** (`computePerProjectCommission`).
  - **Komisyon Detay Bilgisi** (Proje→Daire cascade; an ORTAK daire shows all the contract's daireler
    together).
- **Satış Ekibi:** by **Güncel Satış Temsilcisi** (`SaleForReports.currentSalesReps`,
  `getCurrentSalesReps` → `PersonRef[]`). Full counting: a shared sale counts fully in each rep's row
  (rows don't sum; "Paylaşılan" column + footnote). No salesRep sub-reports.
- `SaleForReports` carries `salesChannel`, `paymentEntryMode`, `currentSalesReps`.

## Export
- **Excel is data-only, permanently** (no charts). It covers the full dataset and is view+filter-aware
  where the screen is (Vadesi Geçmiş).
- **PDF (all 5 report pages)** — shared infra:
  - **Model:** `src/lib/pdf/report-pdf-model.ts` — server-import-free blocks `ReportPdfModel` = `{title,
    subtitle?, sections[]}`; a section has optional heading/description/kpis/chart/pie/table/note;
    size caps in `REPORT_PDF_LIMITS`.
  - Section type `ReportPdfSection`; pie payload type `ReportPdfPie`.
  - **Document:** `report-pdf-document.tsx` — `ReportPdfDocument({model, company})`: A4, fixed navy/gold header/footer
    "Sayfa X / Y", each section on a new page (`break`), zebra/gold-total tables.
  - **Route:** `POST /api/raporlar/export-pdf` — `checkPermissionRoute("reports.export")`,
    `validateModel` caps + `data:image/png;base64,` check, company name/logo, `registerPdfFonts`,
    `renderToBuffer`.
  - **Client:** `raporlar/chart-to-png.ts` (recharts `svg.recharts-surface` → 2× canvas PNG; charts
    use fixed hex colors so this is safe), `use-report-pdf-export.ts` (`useReportPdfExport`: each tab's
    `buildPdfModel` uses the on-screen filtered+paginated data, then POSTs and downloads via
    `downloadBlob`), `export-buttons.tsx` (`ExportButtons`).
  - **Tables:** flex-width `TableView`.
- **PDF matches the screen:** active filters, pagination ("X / Y satır" note) and the ORTAK combined-row
  conventions. A chart is embedded only while chart view is active (list view → table only).
- **Pie/donut charts are drawn NATIVELY** as vectors in `ReportPdfDocument` (`PieView`, `@react-pdf`
  Svg/Path/Line/Text/Circle) from structured `section.pie`. SVG→PNG capture loses outside labels.
  Colors = on-screen `PIE_PALETTE`; only the start angle differs from recharts (cosmetic). Bar/line
  charts go through PNG.
