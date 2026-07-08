"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { DatePicker } from "@/components/ui/date-picker";
import { formatEUR } from "@/lib/format";
import {
  PAYMENT_METHOD_LABELS,
  EXCHANGE_RATE_TYPE_LABELS,
} from "@/lib/labels";
import { CurrencyField } from "./currency-field";
import { collectionSchema, type CollectionFormValues } from "./schema";
import { createCollection, updateCollection, previewTcmbRate, type SerializedCollection } from "./actions";

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

function defaultFormValues(collection?: SerializedCollection): CollectionFormValues {
  if (!collection) {
    return {
      collectionDate: new Date(),
      originalCurrency: "EUR",
      originalAmount: 0,
      exchangeRateType: "MERKEZ_BANKASI",
      exchangeRate: undefined,
      paymentMethod: "BANKA",
      notes: "",
    };
  }
  return {
    collectionDate: collection.collectionDate,
    originalCurrency: collection.originalCurrency,
    originalAmount: collection.originalAmount,
    exchangeRateType: collection.exchangeRateType as CollectionFormValues["exchangeRateType"],
    exchangeRate: collection.exchangeRate ?? undefined,
    paymentMethod: collection.paymentMethod as CollectionFormValues["paymentMethod"],
    notes: collection.notes ?? "",
  };
}

export function CollectionDialog({
  saleId,
  collection,
  onSaved,
  trigger,
}: {
  saleId: string;
  collection?: SerializedCollection;
  onSaved: (collection: SerializedCollection) => void;
  trigger?: ReactNode;
}) {
  const router = useRouter();
  const isEditMode = !!collection;
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewRate, setPreviewRate] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const form = useForm<CollectionFormValues>({
    resolver: zodResolver(collectionSchema),
    defaultValues: defaultFormValues(collection),
  });

  const originalCurrency = useWatch({ control: form.control, name: "originalCurrency" });
  const originalAmount = useWatch({ control: form.control, name: "originalAmount" });
  const exchangeRateType = useWatch({ control: form.control, name: "exchangeRateType" });
  const exchangeRateManual = useWatch({ control: form.control, name: "exchangeRate" });
  const collectionDate = useWatch({ control: form.control, name: "collectionDate" });

  const isEur = originalCurrency === "EUR";

  useEffect(() => {
    if (open) {
      form.reset(defaultFormValues(collection));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (isEur || exchangeRateType !== "MERKEZ_BANKASI" || !originalCurrency || !collectionDate) {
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

  const effectiveRate = isEur
    ? 1
    : exchangeRateType === "MERKEZ_BANKASI"
      ? previewRate
      : n(exchangeRateManual);
  const amountEurPreview =
    effectiveRate !== null ? n(originalAmount) * effectiveRate : null;

  async function onSubmit(values: CollectionFormValues) {
    setIsSubmitting(true);
    const result = isEditMode
      ? await updateCollection(saleId, collection!.id, values)
      : await createCollection(saleId, values);
    setIsSubmitting(false);

    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(isEditMode ? "Tahsilat güncellendi." : "Tahsilat eklendi.");
    onSaved(result.collection);
    if (!isEditMode) {
      form.reset(defaultFormValues());
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      {trigger ? (
        <span onClick={() => setOpen(true)}>{trigger}</span>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Tahsilat Ekle
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isEditMode ? "Tahsilatı Düzenle" : "Tahsilat Ekle"}</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
                      <FormLabel>Kur (1 {originalCurrency} = ? EUR)</FormLabel>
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
                      {amountEurPreview !== null
                        ? formatEUR(amountEurPreview)
                        : "—"}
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
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                  {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}
