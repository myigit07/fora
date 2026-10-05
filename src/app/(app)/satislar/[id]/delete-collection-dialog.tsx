"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { deleteCollection, deleteContractCollection } from "./actions";

// Hedef: bir dairenin tahsilatı (saleId) YA DA ORTAK sözleşme tahsilatı (contractId).
export function DeleteCollectionDialog({
  saleId,
  contractId,
  collectionId,
  onDeleted,
}: {
  saleId?: string;
  contractId?: string;
  collectionId: string;
  onDeleted?: (collectionId: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    const result = contractId
      ? await deleteContractCollection(contractId, collectionId)
      : await deleteCollection(saleId!, collectionId);
    setIsDeleting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Tahsilat silindi.");
    onDeleted?.(collectionId);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
        <span className="sr-only">Sil</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tahsilatı Sil</DialogTitle>
            <DialogDescription>
              Bu tahsilatı silmek istediğinizden emin misiniz? Bu işlem geri
              alınamaz.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isDeleting}
            >
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Siliniyor...
                </>
              ) : (
                "Sil"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
