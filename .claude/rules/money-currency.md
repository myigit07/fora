---
paths:
  - "src/lib/money/**"
  - "src/lib/tcmb.ts"
  - "src/lib/tcmb-core.ts"
  - "src/lib/payments.ts"
  - "src/lib/contract-rate.ts"
  - "src/lib/format.ts"
  - "src/lib/date-range.ts"
  - "src/components/ui/money.tsx"
  - "src/app/?app?/satislar/?id?/payment-form-fields.tsx"
  - "src/app/?app?/satislar/contract-rate-fields.tsx"
  - "src/app/?app?/sozlesmeler/?id?/contract-rate-dialog.tsx"
  - "src/app/?app?/sozlesmeler/?id?/contract-currency-dialog.tsx"
---

# Çoklu para birimi (multi-currency) — current behavior

Update IN PLACE; no phase/commit history. Before the next production release, `TZ=Europe/Istanbul`
must also be set on the production service.

## Business rules
- **Currency scope:** ONE currency per contract, chosen at creation; every daire uses it. Liste
  Fiyatı (Brüt/Net), Satış, Komisyon (+ its payments), Baz, indirimler, ek işler, masraf and taksit
  are all in the contract currency.
- **"Eur" field names:** fields with "Eur" in their name may hold the contract currency.
- **Daire Kartı list price:** carries its own `listPriceCurrency` (default EUR) and is never
  auto-converted. A sold daire shows the sale's currency.
- **Yellow warning** (`isListPriceManual`, enforced client AND server in createContract /
  addApartmentToContract / updateSale): `listPriceGrossManual` = hand-edited OR contract currency ≠
  `Apartment.listPriceCurrency`. The number is carried over unconverted and the EXISTING text "Liste
  Fiyatı'nı (Brüt) manuel değiştiriyorsunuz." is shown. Never add a new warning text.
- **Contract rate is LOCKED** on the contract (`src/lib/contract-rate.ts`,
  `npm run test:contract-rate`).
  - `resolveContractRate` sets the rate by mode: EUR → 1; MERKEZ_BANKASI → TCMB bulletin of the
    contract date; MANUEL → the user enters the EUR equivalent of the TOTAL Satış Fiyatı and the rate
    is derived (`deriveManualRate`, weight = all daires).
  - Price edits and added daires keep the rate. Only "Kuru düzenle" (`updateContractRate`,
    `contract.manage` = FINANS only, non-EUR, not cancelled, audit-logged) changes it, and that
    affects only unrealized amounts.
  - EUR equivalents always come from the stored rate through the shared functions — never
    re-implemented.
- **Realized vs. unrealized:** realized amounts (tahsilat, komisyon payment) convert to EUR at THAT
  DAY's rate (except "Manuel Karşılık" records, see below). Unrealized amounts (sale, remaining,
  overdue) convert at the CONTRACT rate.
- **Contract currency for calculations:** Tahsilat %, kalan, FIFO taksit and overpayment are always
  computed in the contract currency (`Collection.contractAmount`).
- **Kur farkı** = realized EUR − EUR at the contract rate, shown with a small green (gain) / red
  (loss) marker (`FxDiffMark`).
- **Test data:** existing test data migrated as EUR with rate 1.

## Payment entry (tahsilat / komisyon ödemesi / ek iş tahsilatı)
- **Shared form:** `satislar/[id]/payment-form-fields.tsx` (`PaymentFormFields` + `usePaymentForm`).
- **One resolver:** all write actions (`createCollection`, `updateCollection`,
  `createContractCollection`, `createCommissionPayment`, `createExtraWorksCollection`) call
  `resolvePaymentForWrite` (`src/lib/payments.ts`) → `resolvePaymentAmounts` (`src/lib/money`).
- **Live preview:** `previewPayment` runs the SAME resolver (shown = saved). Test:
  `npm run test:payments`.
- **No redundant equivalent lines:** the form's preview shows "EUR Karşılığı" only when the payment
  currency ≠ EUR, and "Sözleşme Karşılığı (X)" only for a non-EUR contract paid in a different
  currency (no rows → no box); in Manuel Karşılık mode NEITHER line is shown. Collection lists (SaleCard, Ortak Tahsilat Listesi) follow the same
  rule per column: a cell that would repeat the original amount is left empty and the column is
  hidden when every row is like that. "EUR Karşılığı" is always kept in non-EUR contracts because it
  carries `FxDiffMark` (kur farkı).
- **"Manuel Karşılık" (MANUEL, payment currency ≠ contract currency) — AMOUNT-based, no rate field:**
  - The user types the equivalent AMOUNT in the contract currency ("Manuel Karşılık (EUR)",
    `manualContractAmount`, any positive amount) → `contractAmount` (deducted from the debt).
  - `amountEur`: EUR payment → the paid amount; EUR contract → = the manual amount (kur farkı 0);
    non-EUR contract → manual amount × the payment day's TCMB contract→EUR rate, or the contract's
    LOCKED rate when TCMB is unreachable (`eurFromContractRate`: form warning "Merkez Bankası kuruna
    ulaşılamadı; EUR değeri sözleşme kuruyla hesaplandı" + audit note "EUR değeri kaynağı"). The EUR
    value is for reports only, never shown in the form, never changes the debt.
  - Labels: payment-form-only `PAYMENT_RATE_MODE_LABELS` ("Manuel Karşılık"); the wizard's Sözleşme
    Kuru and Log Kayıtları keep `EXCHANGE_RATE_TYPE_LABELS`.
  - Lists (Satış Kartı tahsilat + komisyon, Ortak Tahsilat Listesi, Acente Kartı Komisyon Ödemeleri)
    and the Müşteri Fişi show `paymentRateNote` (`format.ts`): "Manuel karşılık (≈ 1 EUR = 55 TRY)"
    — implied rate from the two AMOUNTS, 4-decimal rounding (never 54,9999); Merkez Bankası rows
    show the used rate "Kur: 1 EUR = 55,0826 TRY" (the Müşteri Fişi omits that Merkez Bankası line on
    non-EUR contracts).
  - Editing a manual record pre-fills Manuel Karşılık with the stored `contractAmount`.
  - Merkez Bankası mode is unchanged; TCMB unreachable there: the form opens a manual EUR field
    (`manualAmountEur`) and the record is saved as MANUEL.
- **Kur farkı display:** `FxDiffMark` renders BELOW the amount, small and labeled ("Kur farkı +€ 1,20"),
  hidden when |fark| < 0,005. After the Manuel Karşılık rule it can only appear for Merkez Bankası
  rows (and manual rows of non-EUR contracts), i.e. when the day's EUR value differs from the
  contract-rate EUR value.
- **Currency options:** company `CurrencyOption` ∩ `TCMB_CURRENCY_CODES`
  (`getPaymentCurrencyOptions`). The contract currency and an edited record's own currency are always
  kept. The server rejects other codes; the hard-coded `CURRENCY_OPTIONS` and free-text "Diğer" were
  removed.

## Stored FX direction (never change)
- `Collection.exchangeRate` is stored **foreign→EUR** (e.g. 0,0284 for TRY) and `amountEur =
  originalAmount × exchangeRate`. `getTcmbEurRate` returns the same direction.
- Users read/enter the market convention "1 EUR = X" (35,20 TRY). Convert ONLY at the display/input
  boundary: `formatMarketRate` (`format.ts`), used e.g. in `sale-financials.tsx` and
  `audit-log-display.ts`.

## Contract currency selection / change
- **Switch:** `CONTRACT_CURRENCY_SELECTION_ENABLED = true` (`src/lib/money`).
  - Wizard step 1 shows "Sözleşme Para Birimi" (options via
    `getPaymentCurrencyOptions(companyId, ["EUR"])`, passed as `currencyOptions` by `/satislar/yeni`
    and `getQuickSaleFormData`).
  - Sözleşme Kartı shows "Para birimini değiştir" (`contract-currency-dialog.tsx` →
    `getContractCurrencyChangeContext` / `changeContractCurrency`).
  - `false` hides both, and `assertContractCurrencyAllowed` rejects non-EUR server-side.
- **Shared UI:** `satislar/contract-rate-fields.tsx` (wizard "Sözleşme Kuru" + `contract-rate-dialog.tsx`).
  Preview via `previewContractRate` — read-only, allowed with `["sale.create", "contract.manage"]`
  so SATIS can pick a rate in the wizard while editing an existing contract's rate stays FINANS-only.
- **Changing currency** (`contract-currency-dialog.tsx` → `getContractCurrencyChangeContext` /
  `changeContractCurrency`; pure rules in `src/lib/contract/currency-change.ts`,
  `npm run test:currency-change`). Amounts are NEVER converted by rate and NEVER carried over as the
  same number:
  - Per daire the user enters the new Satış Fiyatı + Liste Fiyatı (Brüt) (required); Liste Fiyatı
    (Net) auto from Brüt unless it was manual (then asked); Komisyon per daire for Acente İle, or ONE
    new "Toplam Komisyon (Pazarlıklı)" when the contract has a negotiated total (re-distributed by
    the new Satış Fiyatı ratio). Baz Fiyat / Brüt İndirim / Net İndirim are derived (shown live).
    Ek işler, ceza and masraf kalemleri with a non-zero old value must be re-entered.
  - Taksitler: an editable PREVIEW scaled by new/old Satış Fiyatı (`scaleInstallments`, remainder on
    the last one; ORTAK: the shared plan by the total ratio); dates and installment rows unchanged;
    "Orana göre yeniden hesapla" resets edits. Total must equal the Satış Fiyatı (per daire /
    contract) — save disabled otherwise; an empty plan stays empty.
  - Every collection, ek iş tahsilatı and komisyon ödemesi to be deleted is listed one per line,
    with a stronger warning that deleted commission payments disappear from Acente Kartı / Acente
    Fişi, a required "Kayıtların silineceğini anladım" checkbox (also server-side), and a note that
    already generated Word contracts must be regenerated.
  - Server: `contract.manage` (FINANS) + company + cancelled lock, re-validates everything with
    `validateCurrencyChange` (same sales / installment / expense ids as loaded → else "yeniden
    açın"), new rate weighted by the NEW Satış Fiyatı total, ONE transaction (timeout 30 s: many
    row updates over a remote DB exceed the 5 s default) deleting the payments and writing prices,
    installments, expenses, rate.
  - Audit: CONTRACT UPDATE "para birimi değiştirildi" (old/new currency+rate, negotiated total,
    ORTAK plan + masraf summaries, flat `deleted…`/`…Items`) + one SALE UPDATE per daire with old →
    new amounts (`_currency` per side) and `installmentsSummary`.
  - Daire Kartı list price (EUR) is never touched; the sale's Liste Fiyatı (Brüt) stays flagged
    manual when currencies differ.

## Display
- **Cards / fişler / contract list:** contract amount + small muted EUR in parentheses — "125.000 USD
  (€ 135.000)" (`MoneyWithEur`).
- **Raporlar / Genel Bakış:** EUR + muted contract amount (`EurWithContract`, `stacked` for narrow
  tables).
- **Parentheses rules:** only for non-EUR contracts and only in row-level tables — never on totals or
  summary cards. Rows must not shift.
- **PDF / Excel:** PDF rows use `formatMoneyPairText`. Excel gets "Para Birimi" + "Sözleşme Para
  Birimi Tutarı" columns (`ExportSheet.numberColumns`).
- **Formatters:** `formatMoney(amount, currency)` (`src/lib/money`, EUR output identical to
  `formatEUR`).
- **WhatsApp:** templates show "120.000 USD (€ 105.483)".
- **Audit:** `toAuditJsonWithCurrency` adds a hidden `_currency` so money fields render in that unit
  (old logs stay EUR).
- **Word:** money tags in the contract currency + `{para_birimi}`. A mixed-currency TOPLU bundle never
  sums currencies ("€ 250.000 + 120.000 USD").
- EUR contracts render exactly as before everywhere.
- **MOST CRITICAL:** reports/Genel Bakış never sum raw amounts — EUR conversion happens only in
  `loadSalesForReports` (see `raporlar.md`).

## TCMB layer (`tcmb.ts` + pure `tcmb-core.ts`, `npm run test:tcmb`)
- **Cross rates:** ForexBuying, X→EUR = (X_TRY/X_unit) ÷ (EUR_TRY/EUR_unit). `<Unit>` is honored
  (JPY per 100).
- **Calendar day:** ALWAYS the Europe/Istanbul day (`istanbulDateKey`). The DatePicker emits Turkish
  local midnight (= previous day 21:00 UTC), so never use `getDate()`/`getFullYear()` for rate dates.
- **Bulletin lookup:**
  - Walks back up to 7 days (weekend/holiday 404).
  - Today → `today.xml` (before 15:30 it returns the previous business day; the bulletin date is read
    from the XML).
  - Whole bulletins are cached in `TcmbRate` (global, not company-scoped).
  - 5 s timeout per fetch. A network error stops the walk with `TcmbUnavailableError` → manual entry.
- `getTcmbEurRate` returns `{rate, bulletinDate}`; the bulletin date is stored as `rateDate`.

## Calendar-day rule (`src/lib/date-range.ts`, `APP_TIME_ZONE = "Europe/Istanbul"`, `npm run test:dates`)
- A bare `YYYY-MM-DD` is a Turkish calendar day: `parseRangeStart/End` → 00:00–23:59:59.999
  Istanbul (`istanbulDayStart/End`, Intl offset, not a hard-coded +3).
- A full ISO instant from the browser is used verbatim. Never `new Date("YYYY-MM-DD")` for filters.
- `toLocalDateParam` = local `YYYY-MM-DD` for date-only consumers (Log Kayıtları).
- Tests must pass under TZ=UTC and TZ=Europe/Istanbul.
