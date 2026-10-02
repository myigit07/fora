"use client";

import { useEffect, useState, type ReactNode } from "react";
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
import { createCommissionPayment, updateCommissionPayment } from "./actions";
import { PaymentFormFields, emptyPaymentValues, usePaymentForm } from "./payment-form-fields";

/** Düzenlenecek komisyon ödemesinin forma geri yüklenen alanları. */
export type EditableCommissionPayment = {
  id: string;
  paymentDate: Date;
  originalAmount: number;
  originalCurrency: string;
  exchangeRateType: "MERKEZ_BANKASI" | "MANUEL";
  contractAmount: number;
  amountEur: number;
  paymentMethod: "BANKA" | "NAKIT";
  notes: string | null;
};

function defaultFormValues(payment?: EditableCommissionPayment): CommissionPaymentFormValues {
  if (!payment) return emptyPaymentValues();
  const isManual = payment.exchangeRateType === "MANUEL";
  return {
    date: payment.paymentDate,
    originalCurrency: payment.originalCurrency,
    originalAmount: payment.originalAmount,
    exchangeRateType: payment.exchangeRateType,
    // Tahsilat düzenleme ile aynı: MANUEL kayıtta elle girilmiş karşılıklar geri
    // yüklenir; MERKEZ_BANKASI TCMB'den yeniden hesaplanır.
    manualContractAmount: isManual ? payment.contractAmount : undefined,
    manualAmountEur: isManual ? payment.amountEur : undefined,
    paymentMethod: payment.paymentMethod,
    notes: payment.notes ?? "",
  };
}

// Komisyon ödemesi ekle / düzenle — tahsilatla aynı form ve çözücü (çoklu para
// birimi): varsayılan sözleşme para biriminde; farklı birimde ödenirse sözleşme
// birimine çevrilerek komisyondan düşer, gerçek EUR ödeme günü kuruyla.
// `payment` verilirse düzenleme modu (`trigger` ile açılır).
export function CommissionPaymentDialog({
  saleId,
  payment,
  trigger,
}: {
  saleId: string;
  payment?: EditableCommissionPayment;
  trigger?: ReactNode;
}) {
  const router = useRouter();
  const isEditMode = !!payment;
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CommissionPaymentFormValues>({
    resolver: zodResolver(commissionPaymentSchema),
    defaultValues: defaultFormValues(payment),
  });
  const paymentCtx = usePaymentForm(form, { saleId }, open, payment?.originalCurrency);

  useEffect(() => {
    if (open) form.reset(defaultFormValues(payment));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: CommissionPaymentFormValues) {
    setIsSubmitting(true);
    const result = isEditMode
      ? await updateCommissionPayment(saleId, payment!.id, values)
      : await createCommissionPayment(saleId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(isEditMode ? "Komisyon ödemesi güncellendi." : "Komisyon ödemesi eklendi.");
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
          Komisyon Ödemesi Ekle
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isEditMode ? "Komisyon Ödemesini Düzenle" : "Komisyon Ödemesi Ekle"}
            </DialogTitle>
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
