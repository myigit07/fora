"use client";

// "Kuru düzenle" (çoklu para birimi, Karar 8) — yalnız EUR dışı, iptal edilmemiş
// sözleşmede görünür. Kilitli sözleşme kurunu TCMB (sözleşme tarihinin bülteni)
// ya da manuel EUR toplamıyla yeniler; yalnız gerçekleşmemiş tutarların EUR'sunu
// etkiler (tahsilat/komisyon ödemelerinin kendi kurları vardır). Audit log'lu.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ContractRateFields, type ContractRateMode } from "../../satislar/contract-rate-fields";
import { updateContractRate } from "../../satislar/contract-actions";

export function ContractRateDialog({
  contractId,
  currency,
  contractDate,
  saleTotal,
  currentRateLabel,
  currentSource,
}: {
  contractId: string;
  currency: string;
  contractDate: Date;
  /** Tüm dairelerin (iptaller dahil) Satış Fiyatı toplamı. */
  saleTotal: number;
  currentRateLabel: string | null;
  currentSource: ContractRateMode | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ContractRateMode>(currentSource ?? "MERKEZ_BANKASI");
  const [manualEurTotal, setManualEurTotal] = useState<number | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onSave() {
    setIsSubmitting(true);
    const result = await updateContractRate(contractId, {
      rateMode: mode,
      manualEurTotal: mode === "MANUEL" ? manualEurTotal ?? null : null,
    });
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(result.error ?? "Kur güncellenemedi.");
      return;
    }
    toast.success("Sözleşme kuru güncellendi.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Kuru düzenle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sözleşme Kurunu Düzenle</DialogTitle>
            <DialogDescription>
              Mevcut kur: {currentRateLabel ?? "—"}. Yeni kur yalnız gerçekleşmemiş tutarların
              (satış, kalan, vadesi geçmiş) EUR karşılığını değiştirir; tahsilat ve komisyon
              ödemelerinin kendi kurları değişmez.
            </DialogDescription>
          </DialogHeader>
          <ContractRateFields
            currency={currency}
            contractDate={contractDate}
            saleTotal={saleTotal}
            mode={mode}
            manualEurTotal={manualEurTotal}
            onModeChange={setMode}
            onManualEurTotalChange={setManualEurTotal}
          />
          <DialogFooter>
            <Button onClick={onSave} disabled={isSubmitting} loading={isSubmitting}>
              {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
