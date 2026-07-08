"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Calculator } from "lucide-react";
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
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { CurrencyField } from "./currency-field";
import {
  extraWorksCollectionSchema,
  type ExtraWorksCollectionFormValues,
} from "./schema";
import { createExtraWorksCollection, previewTcmbRate } from "./actions";

export function ExtraWorksDialog({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);

  const form = useForm<ExtraWorksCollectionFormValues>({
    resolver: zodResolver(extraWorksCollectionSchema),
    defaultValues: {
      collectionDate: new Date(),
      originalCurrency: "EUR",
      originalAmount: 0,
      amountEur: 0,
      paymentMethod: "BANKA",
      notes: "",
    },
  });

  const originalCurrency = useWatch({ control: form.control, name: "originalCurrency" });
  const originalAmount = useWatch({ control: form.control, name: "originalAmount" });
  const collectionDate = useWatch({ control: form.control, name: "collectionDate" });
  const isEur = originalCurrency === "EUR";

  async function handleCalculate() {
    if (isEur) {
      form.setValue("amountEur", originalAmount);
      return;
    }
    setIsCalculating(true);
    const result = await previewTcmbRate(collectionDate, originalCurrency);
    setIsCalculating(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    form.setValue("amountEur", Number((originalAmount * (result.rate ?? 0)).toFixed(2)));
  }

  async function onSubmit(values: ExtraWorksCollectionFormValues) {
    setIsSubmitting(true);
    const result = await createExtraWorksCollection(saleId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Ek işler tahsilatı eklendi.");
    form.reset({
      collectionDate: new Date(),
      originalCurrency: "EUR",
      originalAmount: 0,
      amountEur: 0,
      paymentMethod: "BANKA",
      notes: "",
    });
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Ek İşler Tahsilatı Ekle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ek İşler Tahsilatı Ekle</DialogTitle>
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

              <FormField
                control={form.control}
                name="amountEur"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>EUR Karşılığı</FormLabel>
                    <div className="flex gap-2">
                      <FormControl>
                        <NumberInput
                          decimals={2}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCalculate}
                        disabled={isCalculating}
                      >
                        <Calculator className="h-4 w-4" />
                        Hesapla
                      </Button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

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
