"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { DropdownDensityProvider } from "@/components/dropdown-density";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useKeyboardAwareDialogScroll } from "@/hooks/use-keyboard-aware-dialog-scroll";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  collectionSchema,
  type CollectionFormValues,
} from "@/app/(app)/satislar/[id]/schema";
import { createCollection } from "@/app/(app)/satislar/[id]/actions";
import {
  PaymentFormFields,
  emptyPaymentValues,
  usePaymentForm,
} from "@/app/(app)/satislar/[id]/payment-form-fields";
import {
  getActiveSalesForQuickCollection,
  type QuickCollectionSaleOption,
} from "@/app/(app)/satislar/quick-collection-actions";

function defaultFormValues(): CollectionFormValues {
  return emptyPaymentValues();
}

/**
 * Reused for both the sidebar "Hızlı Tahsilat Girişi" entry point (no
 * `saleId` — user picks Proje then Daire to resolve one) and the search
 * result "Tahsilat" action (saleId already known, pickers skipped).
 */
export function QuickCollectionDialog({
  saleId: fixedSaleId,
  trigger,
}: {
  saleId?: string;
  trigger: ReactNode;
}) {
  const router = useRouter();
  const needsPicker = !fixedSaleId;
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sales, setSales] = useState<QuickCollectionSaleOption[]>([]);
  const [loadingSales, setLoadingSales] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [selectedSaleId, setSelectedSaleId] = useState("");
  const isMobile = useIsMobile();
  useKeyboardAwareDialogScroll(open && isMobile);

  const form = useForm<CollectionFormValues>({
    resolver: zodResolver(collectionSchema),
    defaultValues: defaultFormValues(),
  });

  useEffect(() => {
    if (!open) return;
    form.reset(defaultFormValues());
    // Must reset synchronously before the async fetch below starts, so the
    // stale selection from the previous time the dialog was open never
    // flashes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjectId("");
    setSelectedSaleId("");
    if (needsPicker) {
      setLoadingSales(true);
      getActiveSalesForQuickCollection()
        .then((rows) => {
          setSales(Array.isArray(rows) ? rows : []);
          setLoadingSales(false);
        })
        .catch(() => {
          setSales([]);
          setLoadingSales(false);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const projectOptions = useMemo(() => {
    const safeSales = Array.isArray(sales) ? sales : [];
    const map = new Map<string, string>();
    for (const s of safeSales) map.set(s.projectId, s.projectName);
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "tr")
    );
  }, [sales]);

  const apartmentOptions = useMemo(
    () => (Array.isArray(sales) ? sales : []).filter((s) => s.projectId === projectId),
    [sales, projectId]
  );

  const resolvedSaleId = fixedSaleId ?? selectedSaleId;
  // Daire değişince para birimi yeni dairenin sözleşme birimine yeniden ayarlanır.
  useEffect(() => {
    form.setValue("originalCurrency", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedSaleId]);
  const paymentCtx = usePaymentForm(form, resolvedSaleId ? { saleId: resolvedSaleId } : null, open);

  async function onSubmit(values: CollectionFormValues) {
    if (!resolvedSaleId) return;
    setIsSubmitting(true);
    const result = await createCollection(resolvedSaleId, values);
    setIsSubmitting(false);

    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Tahsilat eklendi.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          data-keyboard-aware="true"
          className="compact-forms max-h-[90dvh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>Hızlı Tahsilat Girişi</DialogTitle>
          </DialogHeader>
          <DropdownDensityProvider value="compact">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {needsPicker && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Proje</span>
                    <Select
                      value={projectId}
                      onValueChange={(v) => {
                        setProjectId(v ?? "");
                        setSelectedSaleId("");
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {(v: string) =>
                            projectOptions.find((p) => p.id === v)?.name ??
                            (loadingSales ? "Yükleniyor..." : "Proje seçin")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {projectOptions.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Daire</span>
                    <Select
                      value={selectedSaleId}
                      onValueChange={(v) => setSelectedSaleId(v ?? "")}
                      disabled={!projectId}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {(v: string) => {
                            const match = apartmentOptions.find((s) => s.saleId === v);
                            return match
                              ? `${match.unitNo} — ${match.customerName}`
                              : "Daire seçin";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {apartmentOptions.map((s) => (
                          <SelectItem key={s.saleId} value={s.saleId}>
                            {s.unitNo} — {s.customerName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {resolvedSaleId && (
                <PaymentFormFields form={form} ctx={paymentCtx} dateLabel="Tahsilat Tarihi" />
              )}

              <DialogFooter>
                <Button
                  type="submit"
                  disabled={isSubmitting || !resolvedSaleId}
                  loading={isSubmitting}
                >
                  {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
          </DropdownDensityProvider>
        </DialogContent>
      </Dialog>
    </>
  );
}
