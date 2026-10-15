"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import type { AgentCommissionTarget } from "@/lib/agent-commissions";
import {
  commissionPaymentSchema,
  type CommissionPaymentFormValues,
} from "../../../satislar/[id]/schema";
import { createAgentCommissionPayment } from "../../../satislar/[id]/actions";
import {
  PaymentFormFields,
  emptyPaymentValues,
  usePaymentForm,
} from "../../../satislar/[id]/payment-form-fields";

function targetLabel(t: AgentCommissionTarget) {
  return `${t.unitNo} — ${t.customerName}`;
}

// Acente Kartı "Komisyon Ödemesi Ekle" — Hızlı Tahsilat gibi: önce Proje, sonra
// Daire (projeye göre daralır), ardından ortak ödeme formu (para birimi, Merkez
// Bankası kuru / Manuel Karşılık — Satış Kartı'ndaki komisyon formuyla aynı).
// Seçenekler yalnız bu acentenin aktif, Acente İle, iptal edilmemiş satışları;
// ORTAK sözleşmenin daireleri ayrı ayrı, "Ortak · 2026-00xx" etiketiyle.
export function AgentCommissionPaymentDialog({
  agentId,
  targets,
  variant = "default",
}: {
  agentId: string;
  targets: AgentCommissionTarget[];
  variant?: "default" | "outline";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [saleId, setSaleId] = useState("");
  const isMobile = useIsMobile();
  useKeyboardAwareDialogScroll(open && isMobile);

  const form = useForm<CommissionPaymentFormValues>({
    resolver: zodResolver(commissionPaymentSchema),
    defaultValues: emptyPaymentValues(),
  });

  useEffect(() => {
    if (!open) return;
    form.reset(emptyPaymentValues());
    // Önceki açılıştaki seçim görünmesin.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjectId("");
    setSaleId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const projects = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of targets) map.set(t.projectId, t.projectName);
    return [...map].map(([id, name]) => ({ id, name }));
  }, [targets]);
  const apartments = useMemo(() => targets.filter((t) => t.projectId === projectId), [targets, projectId]);

  // Daire değişince para birimi yeni dairenin sözleşme birimine yeniden ayarlanır.
  useEffect(() => {
    form.setValue("originalCurrency", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleId]);
  const paymentCtx = usePaymentForm(form, saleId ? { saleId } : null, open);

  async function onSubmit(values: CommissionPaymentFormValues) {
    if (!saleId) return;
    setIsSubmitting(true);
    const result = await createAgentCommissionPayment(agentId, saleId, values);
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
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Komisyon Ödemesi Ekle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-keyboard-aware="true" className="compact-forms max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Komisyon Ödemesi Ekle</DialogTitle>
          </DialogHeader>
          {targets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Bu acentenin komisyon ödemesi girilebilecek aktif bir satışı yok (Acente İle Satış
              kanalında, iptal edilmemiş sözleşme).
            </p>
          ) : (
            <DropdownDensityProvider value="compact">
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Proje</span>
                    <Select
                      value={projectId}
                      onValueChange={(v) => {
                        setProjectId(v ?? "");
                        setSaleId("");
                      }}
                    >
                      <SelectTrigger className="w-full" aria-label="Proje">
                        <SelectValue>
                          {(v: string) => projects.find((p) => p.id === v)?.name ?? "Proje seçin"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Daire</span>
                    <Select value={saleId} onValueChange={(v) => setSaleId(v ?? "")} disabled={!projectId}>
                      <SelectTrigger className="w-full" aria-label="Daire">
                        <SelectValue>
                          {(v: string) => {
                            const t = apartments.find((a) => a.saleId === v);
                            return t ? targetLabel(t) : "Daire seçin";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {apartments.map((t) => (
                          <SelectItem key={t.saleId} value={t.saleId}>
                            {targetLabel(t)}
                            {t.ortakContractNumber && (
                              <Badge variant="outline" className="ml-2">
                                Ortak · {t.ortakContractNumber}
                              </Badge>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {apartments.find((a) => a.saleId === saleId)?.ortakContractNumber && (
                      <p className="text-xs text-muted-foreground">
                        ORTAK sözleşme: ödeme bu daireye (satışa) bağlanır; komisyon daire bazlıdır.
                      </p>
                    )}
                  </div>

                  {saleId && <PaymentFormFields form={form} ctx={paymentCtx} dateLabel="Ödeme Tarihi" />}

                  <DialogFooter>
                    <Button type="submit" disabled={isSubmitting || !saleId} loading={isSubmitting}>
                      {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
                    </Button>
                  </DialogFooter>
                </form>
              </Form>
            </DropdownDensityProvider>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
