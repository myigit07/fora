"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import {
  extraWorksCollectionSchema,
  type ExtraWorksCollectionFormValues,
} from "./schema";
import { createExtraWorksCollection } from "./actions";
import { PaymentFormFields, emptyPaymentValues, usePaymentForm } from "./payment-form-fields";

// Ek iş tahsilatı — tahsilatla aynı form ve çözücü (çoklu para birimi, Karar 3):
// sözleşme biriminde ek işler tutarından düşer (contractAmount), gerçek EUR
// tahsilat günü kuruyla. Eski "EUR karşılığını elle yaz + Hesapla" akışının yerini
// canlı sunucu önizlemesi aldı.
export function ExtraWorksDialog({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<ExtraWorksCollectionFormValues>({
    resolver: zodResolver(extraWorksCollectionSchema),
    defaultValues: emptyPaymentValues(),
  });
  const paymentCtx = usePaymentForm(form, { saleId }, open);

  useEffect(() => {
    if (open) form.reset(emptyPaymentValues());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: ExtraWorksCollectionFormValues) {
    setIsSubmitting(true);
    const result = await createExtraWorksCollection(saleId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Ek işler tahsilatı eklendi.");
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
              <PaymentFormFields form={form} ctx={paymentCtx} dateLabel="Tahsilat Tarihi" />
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
