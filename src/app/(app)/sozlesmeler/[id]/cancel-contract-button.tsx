"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cancelContract } from "../../satislar/contract-actions";

// Faz 5c — the SINGLE cancellation entry point. Cancels the whole contract (and
// every sale in it) atomically, then locks it read-only. IRREVERSIBLE.
export function CancelContractButton({
  contractId,
  contractNumber,
  apartmentCount,
}: {
  contractId: string;
  contractNumber: string;
  apartmentCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onConfirm() {
    setIsSubmitting(true);
    const result = await cancelContract(contractId);
    setIsSubmitting(false);

    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Sözleşme iptal edildi.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        <Ban className="h-4 w-4" />
        Sözleşmeyi İptal Et
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sözleşmeyi İptal Et</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Sözleşme {contractNumber}</span>{" "}
            ve içindeki <span className="font-medium text-foreground">TÜM satışları ({apartmentCount} adet)</span>{" "}
            iptal etmek istediğinizden emin misiniz? Bu işlem <span className="font-medium text-foreground">geri
            alınamaz</span> ve sözleşmeyi salt-okunur hale getirecektir. Daireler tekrar müsait
            duruma alınacak; tahsilat, komisyon ve taksit kayıtları arşiv amaçlı korunacaktır.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirm}
              disabled={isSubmitting}
              loading={isSubmitting}
            >
              {isSubmitting ? "İptal ediliyor..." : "Evet, Sözleşmeyi İptal Et"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
