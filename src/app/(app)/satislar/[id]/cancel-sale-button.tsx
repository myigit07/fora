"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cancelSale } from "../actions";

export function CancelSaleButton({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onConfirm() {
    setIsSubmitting(true);
    const result = await cancelSale(saleId);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Satış iptal edildi.");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        İptal Et
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Satışı İptal Et</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Bu satışı iptal etmek istediğinize emin misiniz? Daire tekrar
            müsait duruma alınacaktır.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirm}
              disabled={isSubmitting} loading={isSubmitting}
            >
              {isSubmitting ? "İptal ediliyor..." : "Evet, İptal Et"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
