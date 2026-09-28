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
  commissionPaymentSchema,
  type CommissionPaymentFormValues,
} from "./schema";
import { createCommissionPayment } from "./actions";
import { PaymentFormFields, emptyPaymentValues, usePaymentForm } from "./payment-form-fields";

// Komisyon ödemesi — tahsilatla aynı form ve çözücü (çoklu para birimi, Karar 2):
// varsayılan sözleşme para biriminde; farklı birimde ödenirse sözleşme birimine
// çevrilerek komisyondan düşer, gerçek EUR ödeme günü kuruyla.
export function CommissionPaymentDialog({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CommissionPaymentFormValues>({
    resolver: zodResolver(commissionPaymentSchema),
    defaultValues: emptyPaymentValues(),
  });
  const paymentCtx = usePaymentForm(form, { saleId }, open);

  useEffect(() => {
    if (open) form.reset(emptyPaymentValues());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: CommissionPaymentFormValues) {
    setIsSubmitting(true);
    const result = await createCommissionPayment(saleId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Komisyon ödemesi eklendi.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Komisyon Ödemesi Ekle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Komisyon Ödemesi Ekle</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <PaymentFormFields form={form} ctx={paymentCtx} dateLabel="Ödeme Tarihi" />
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
