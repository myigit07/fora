"use client";

import type { ReactNode } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { Money } from "@/components/ui/money";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { formatPercent } from "@/lib/format";
import { EUR, currencySymbol, isListPriceManual } from "@/lib/money";
import {
  LISTE_NET_ORANI,
  calcListPriceNet,
  derivePricing,
  nextListPrices,
  resolveListPriceNet,
  type ListPriceUpdates,
} from "@/lib/contract/pricing";

// Satış fiyat bloğu — Sözleşme sihirbazının daire kartı, "Daire Ekle" formu ve
// tek-satış düzenleme formu bu TEK bileşeni kullanır. Sıra sabittir:
// Liste (Brüt) → Liste (Net) → Satış Fiyatı → Komisyon → Baz Fiyat → Brüt İndirim
// → Net İndirim. Son üçü salt-okunurdur ve pricing.ts'ten türetilir (sunucuyla
// aynı formül). Elemanları bir fragment olarak döndürür; ızgarayı üst bileşen verir.

const FIELDS = [
  "listPriceGrossEur",
  "listPriceGrossManual",
  "listPriceNetEur",
  "listPriceNetManual",
  "salePriceEur",
  "commissionAmountEur",
] as const;
type PricingField = (typeof FIELDS)[number];

const SET_OPTIONS = { shouldDirty: true, shouldValidate: true } as const;

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

type Props = {
  /** "" for a flat form (sale edit), `daires.${i}.` inside the contract wizard. */
  prefix: string;
  isAgentChannel: boolean;
  /** Negotiated-total mode: the distributed (read-only) commission; null otherwise. */
  distributedCommissionEur: number | null;
  /** The picked apartment's Daire Kartı list price (enables "Daire Kartı fiyatına dön"). */
  apartmentListPriceEur: number | null;
  /** Daire Kartı liste fiyatının para birimi ve sözleşme para birimi — farklıysa
   * fiyata dönülse de manuel (sarı uyarı) kalır; fiyat asla otomatik çevrilmez. */
  apartmentListPriceCurrency?: string;
  contractCurrency?: string;
};

export function SalePricingFields({
  prefix,
  isAgentChannel,
  distributedCommissionEur,
  apartmentListPriceEur,
  apartmentListPriceCurrency,
  contractCurrency = EUR,
}: Props) {
  const { control, setValue, getValues } = useFormContext();
  const name = (f: PricingField) => `${prefix}${f}`;
  const [gross, isGrossManual, net, isNetManual, sale, commissionInput] = useWatch({
    control,
    name: FIELDS.map(name),
  });

  const isNegotiated = distributedCommissionEur != null;
  const commission = !isAgentChannel
    ? 0
    : isNegotiated
      ? distributedCommissionEur
      : num(commissionInput);
  const listPriceNet = resolveListPriceNet(num(gross), num(net), Boolean(isNetManual));
  const derived = derivePricing({
    listPriceGrossEur: num(gross),
    listPriceNetEur: listPriceNet,
    salePriceEur: num(sale),
    commissionAmountEur: commission,
  });

  function applyListPrices(updates: ListPriceUpdates) {
    setValue(name("listPriceGrossEur"), updates.listPriceGrossEur, SET_OPTIONS);
    setValue(name("listPriceGrossManual"), updates.listPriceGrossManual, SET_OPTIONS);
    if (updates.listPriceNetEur !== undefined) {
      setValue(name("listPriceNetEur"), updates.listPriceNetEur, SET_OPTIONS);
    }
  }

  function handleGrossChange(value: number) {
    applyListPrices(
      nextListPrices(num(value), true, Boolean(getValues(name("listPriceNetManual")))),
    );
  }

  function resetGrossToApartment() {
    if (apartmentListPriceEur == null) return;
    applyListPrices(
      nextListPrices(
        apartmentListPriceEur,
        isListPriceManual(false, contractCurrency, apartmentListPriceCurrency),
        Boolean(isNetManual),
      ),
    );
  }

  function handleNetChange(value: number) {
    setValue(name("listPriceNetEur"), num(value), SET_OPTIONS);
    setValue(name("listPriceNetManual"), true, SET_OPTIONS);
  }

  function resetNetToAuto() {
    setValue(name("listPriceNetManual"), false, SET_OPTIONS);
    setValue(name("listPriceNetEur"), calcListPriceNet(num(gross)), SET_OPTIONS);
  }

  const netPercentLabel = formatPercent(LISTE_NET_ORANI, 0);

  return (
    <>
      <FormField
        control={control}
        name={name("listPriceGrossEur")}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Liste Fiyatı (Brüt) ({currencySymbol(contractCurrency)})</FormLabel>
            <FormControl>
              <NumberInput decimals={2} value={field.value} onChange={handleGrossChange} />
            </FormControl>
            {isGrossManual && (
              <ManualWarning
                text="Liste Fiyatı'nı (Brüt) manuel değiştiriyorsunuz."
                resetLabel={apartmentListPriceEur != null ? "Daire Kartı fiyatına dön" : undefined}
                onReset={resetGrossToApartment}
              />
            )}
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name={name("listPriceNetEur")}
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              Liste Fiyatı (Net) ({currencySymbol(contractCurrency)})
              {!isNetManual && (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  — Brüt × {netPercentLabel}
                </span>
              )}
            </FormLabel>
            <FormControl>
              <NumberInput decimals={2} value={field.value} onChange={handleNetChange} />
            </FormControl>
            {isNetManual && (
              <ManualWarning
                text="Liste Fiyatı (Net) manuel değiştiriyorsunuz."
                resetLabel={`Otomatiğe dön (Brüt × ${netPercentLabel})`}
                onReset={resetNetToAuto}
              />
            )}
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name={name("salePriceEur")}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Satış Fiyatı ({currencySymbol(contractCurrency)})</FormLabel>
            <FormControl>
              <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      {!isAgentChannel ? (
        <FormItem>
          <FormLabel>Komisyon Tutarı</FormLabel>
          <ReadOnlyValue muted>
            <Money value={0} currency={contractCurrency} />
            <span className="ml-1.5">— Direkt satış, komisyon uygulanmaz</span>
          </ReadOnlyValue>
        </FormItem>
      ) : isNegotiated ? (
        <FormItem>
          <FormLabel>Komisyon Tutarı (dağıtılan)</FormLabel>
          <ReadOnlyValue>
            <Money value={commission} currency={contractCurrency} />
            <RatioSuffix ratio={derived.commissionRate} />
          </ReadOnlyValue>
        </FormItem>
      ) : (
        <FormField
          control={control}
          name={name("commissionAmountEur")}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Komisyon Tutarı ({currencySymbol(contractCurrency)})</FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <p className="text-xs text-muted-foreground">
                Komisyon oranı (bilgi amaçlı): {formatPercent(derived.commissionRate)}
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      <FormItem>
        <FormLabel>Baz Fiyat (otomatik)</FormLabel>
        <ReadOnlyValue strong>
          <Money value={derived.basePriceEur} currency={contractCurrency} />
        </ReadOnlyValue>
      </FormItem>

      <FormItem>
        <FormLabel>Brüt İndirim (otomatik)</FormLabel>
        <ReadOnlyValue>
          <Money value={derived.grossDiscount.tutar} currency={contractCurrency} />
          <RatioSuffix ratio={derived.grossDiscount.oran} />
        </ReadOnlyValue>
      </FormItem>

      <FormItem>
        <FormLabel>Net İndirim (otomatik)</FormLabel>
        <ReadOnlyValue>
          <Money value={derived.netDiscount.tutar} currency={contractCurrency} />
          <RatioSuffix ratio={derived.netDiscount.oran} />
        </ReadOnlyValue>
      </FormItem>
    </>
  );
}

function ReadOnlyValue({
  children,
  strong = false,
  muted = false,
}: {
  children: ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm tabular-nums ${
        strong ? "font-semibold" : ""
      } ${muted ? "text-muted-foreground" : ""}`}
    >
      {children}
    </div>
  );
}

function RatioSuffix({ ratio }: { ratio: number }) {
  return <span className="ml-1.5 text-muted-foreground">({formatPercent(ratio)})</span>;
}

function ManualWarning({
  text,
  resetLabel,
  onReset,
}: {
  text: string;
  resetLabel?: string;
  onReset: () => void;
}) {
  return (
    <div className="mt-1.5 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-text">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="flex-1">{text}</span>
      {resetLabel && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-2 hover:underline"
        >
          <RotateCcw className="h-3 w-3" />
          {resetLabel}
        </button>
      )}
    </div>
  );
}
