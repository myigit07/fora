"use client";

import { useEffect, useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { DatePicker } from "@/components/ui/date-picker";
import { Money } from "@/components/ui/money";
import { PAYMENT_METHOD_LABELS, EXCHANGE_RATE_TYPE_LABELS } from "@/lib/labels";
import { CurrencyField } from "./currency-field";
import { previewTcmbRate } from "./actions";
import type { CollectionFormValues } from "./schema";

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

/**
 * Watches the currency/amount/rate fields of a collection form and resolves
 * the live EUR-equivalent preview, fetching a TCMB rate when applicable.
 * Shared by CollectionDialog and QuickCollectionDialog so both stay in sync.
 */
export function useCollectionRatePreview(form: UseFormReturn<CollectionFormValues>) {
  const [previewRate, setPreviewRate] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const originalCurrency = useWatch({ control: form.control, name: "originalCurrency" });
  const originalAmount = useWatch({ control: form.control, name: "originalAmount" });
  const exchangeRateType = useWatch({ control: form.control, name: "exchangeRateType" });
  const exchangeRateManual = useWatch({ control: form.control, name: "exchangeRate" });
  const collectionDate = useWatch({ control: form.control, name: "collectionDate" });

  const isEur = originalCurrency === "EUR";

  useEffect(() => {
    if (isEur || exchangeRateType !== "MERKEZ_BANKASI" || !originalCurrency || !collectionDate) {
      // Clears any stale preview from a previous field combination before
      // the (possibly skipped) TCMB fetch below runs.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreviewRate(null);
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    previewTcmbRate(collectionDate, originalCurrency).then((result) => {
      if (cancelled) return;
      setPreviewLoading(false);
      if (result.error) {
        setPreviewError(result.error);
        setPreviewRate(null);
      } else {
        setPreviewRate(result.rate ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isEur, exchangeRateType, originalCurrency, collectionDate]);

  // MANUEL: the user now types the MARKET rate (1 EUR = X foreign, e.g. 35,20).
  // We invert it here so `effectiveRate` stays foreign→EUR — matching both the
  // stored value and the server's `amountEur = originalAmount × exchangeRate`.
  // The live preview therefore mirrors exactly what gets saved.
  const manualMarketRate = n(exchangeRateManual);
  const effectiveRate = isEur
    ? 1
    : exchangeRateType === "MERKEZ_BANKASI"
      ? previewRate
      : manualMarketRate > 0
        ? 1 / manualMarketRate
        : null;
  const amountEurPreview =
    effectiveRate !== null ? n(originalAmount) * effectiveRate : null;

  return { isEur, originalCurrency, exchangeRateType, previewLoading, previewError, amountEurPreview };
}

export function CollectionFormFields({
  form,
  isEur,
  originalCurrency,
  exchangeRateType,
  previewLoading,
  previewError,
  amountEurPreview,
}: {
  form: UseFormReturn<CollectionFormValues>;
  isEur: boolean;
  originalCurrency: string;
  exchangeRateType: string;
  previewLoading: boolean;
  previewError: string | null;
  amountEurPreview: number | null;
}) {
  return (
    <>
      <FormField
        control={form.control}
        name="collectionDate"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Tahsilat Tarihi</FormLabel>
            <DatePicker value={field.value} onChange={field.onChange} />
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="originalCurrency"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Para Birimi</FormLabel>
              <CurrencyField value={field.value} onChange={field.onChange} />
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="originalAmount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Orijinal Tutar</FormLabel>
              <FormControl>
                <NumberInput
                  decimals={2}
                  value={field.value}
                  onChange={field.onChange}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {!isEur && (
        <FormField
          control={form.control}
          name="exchangeRateType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Kur Tipi</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v: string) => EXCHANGE_RATE_TYPE_LABELS[v] ?? v}
                    </SelectValue>
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="MERKEZ_BANKASI">
                    Merkez Bankası Kuru
                  </SelectItem>
                  <SelectItem value="MANUEL">Manuel Kur</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      {!isEur && exchangeRateType === "MANUEL" && (
        <FormField
          control={form.control}
          name="exchangeRate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Kur (1 EUR = ? {originalCurrency})</FormLabel>
              <FormControl>
                <NumberInput
                  decimals={4}
                  value={field.value}
                  onChange={field.onChange}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      <div className="rounded-lg border bg-muted px-3 py-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">EUR Karşılığı</span>
          {!isEur && exchangeRateType === "MERKEZ_BANKASI" && previewLoading ? (
            <span className="flex items-center gap-1 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Kur alınıyor...
            </span>
          ) : (
            <span className="font-semibold">
              {amountEurPreview !== null ? (
                <Money value={amountEurPreview} />
              ) : (
                "—"
              )}
            </span>
          )}
        </div>
        {previewError && (
          <p className="mt-1 text-xs text-destructive">{previewError}</p>
        )}
      </div>

      <FormField
        control={form.control}
        name="paymentMethod"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Ödeme Yöntemi</FormLabel>
            <Select value={field.value} onValueChange={field.onChange}>
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v: string) => PAYMENT_METHOD_LABELS[v] ?? v}
                  </SelectValue>
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="BANKA">Banka</SelectItem>
                <SelectItem value="NAKIT">Nakit</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="notes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Not</FormLabel>
            <FormControl>
              <Textarea {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
