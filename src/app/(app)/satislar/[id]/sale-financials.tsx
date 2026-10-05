import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";
import { EUR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { derivePricing, toPricingSource } from "@/lib/contract/pricing";

function Field({
  label,
  value,
  strong,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          "min-w-0 truncate text-right tabular-nums " +
          (strong ? "font-semibold" : "font-medium")
        }
      >
        {value}
      </dd>
    </div>
  );
}

// A money value with a small muted suffix — a ratio "(%12,5)" or a "manuel" tag.
function MoneyWithNote({ value, note, currency }: { value: number; note?: string; currency: string }) {
  return (
    <>
      <Money value={value} currency={currency} />
      {note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">({note})</span>}
    </>
  );
}

// Dairenin Fiyat Özeti (çok daireli sözleşmede kayan daire bölümünde). Taksit
// Planı / Tahsilatlar / Komisyon tabloları Sözleşme Kartı sayfasındadır
// (sozlesmeler/[id]/payment-tables/).
export function SaleFinancials({
  isAgentSale,
  showCollectionProgress = true,
  listPriceGrossEur,
  listPriceGrossManual,
  listPriceNetEur,
  listPriceNetManual,
  salePriceEur,
  commissionAmountEur,
  totalCollected,
  currency = EUR,
}: {
  isAgentSale: boolean;
  // Tahsilat durumu çubuğu — ORTAK'ta daire tahsilatı olmadığından gizlenir
  // (%0 yanıltıcı olurdu). Fiyat kırılımı görünür kalır.
  showCollectionProgress?: boolean;
  // Fiyat KAYNAK alanları; Baz Fiyat / Brüt-Net İndirim / komisyon oranı burada
  // pricing.ts ile türetilir (saklanmaz).
  listPriceGrossEur: number;
  listPriceGrossManual: boolean;
  listPriceNetEur: number;
  listPriceNetManual: boolean;
  salePriceEur: number;
  commissionAmountEur: number;
  /** Borçtan düşen toplam tahsilat (sözleşme birimi). */
  totalCollected: number;
  /** Sözleşme para birimi (tutarlar bu birimde). */
  currency?: string;
}) {
  const pricingSource = toPricingSource({
    listPriceGrossEur,
    listPriceNetEur,
    salePriceEur,
    commissionAmountEur,
    salesChannel: isAgentSale ? "ACENTE_ILE" : null,
  });
  const derived = derivePricing(pricingSource);
  const collectedPercent =
    salePriceEur > 0 ? Math.min(100, Math.round((totalCollected / salePriceEur) * 100)) : 0;

  return (
    <section className="card-surface p-4">
      <h2 className="mb-3 text-sm font-semibold text-foreground">Fiyat Özeti</h2>
      <dl className="grid grid-cols-1 gap-x-10 text-sm sm:grid-cols-2">
        <Field
          label="Liste Fiyatı (Brüt)"
          value={<MoneyWithNote currency={currency} value={listPriceGrossEur} note={listPriceGrossManual ? "manuel" : undefined} />}
        />
        <Field
          label="Liste Fiyatı (Net)"
          value={<MoneyWithNote currency={currency} value={listPriceNetEur} note={listPriceNetManual ? "manuel" : undefined} />}
        />
        <Field label="Satış Fiyatı" value={<Money value={salePriceEur} currency={currency} />} strong />
        {isAgentSale ? (
          <Field
            label="Komisyon Tutarı"
            value={
              <MoneyWithNote
                currency={currency}
                value={pricingSource.commissionAmountEur}
                note={formatPercent(derived.commissionRate)}
              />
            }
          />
        ) : (
          <Field label="Komisyon Tutarı" value="Direkt Satış — yok" />
        )}
      </dl>
      <dl className="mt-3 grid grid-cols-1 gap-x-10 border-t pt-3 text-sm sm:grid-cols-2">
        <Field label="Baz Fiyat" value={<Money value={derived.basePriceEur} currency={currency} />} strong />
        <Field
          label="Brüt İndirim"
          value={
            <MoneyWithNote
              currency={currency}
              value={derived.grossDiscount.tutar}
              note={formatPercent(derived.grossDiscount.oran)}
            />
          }
        />
        <Field
          label="Net İndirim"
          value={
            <MoneyWithNote
              currency={currency}
              value={derived.netDiscount.tutar}
              note={formatPercent(derived.netDiscount.oran)}
            />
          }
        />
      </dl>
      {showCollectionProgress && (
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Tahsilat Durumu</span>
            <span
              className={
                "text-2xl font-semibold tabular-nums " +
                (collectedPercent >= 100
                  ? "text-success-text"
                  : collectedPercent >= 50
                    ? "text-foreground"
                    : "text-warning-text")
              }
            >
              %{collectedPercent}
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${collectedPercent}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
