"use client";

import { useState } from "react";
import { Building2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CollectionDialog } from "../../satislar/[id]/collection-dialog";

type Apartment = { saleId: string; label: string };

/**
 * Contract-level "Tahsilat Ekle" entry point on the Sözleşme Kartı. Replaces the
 * old "search your way to the apartment" workflow:
 *  - ORTAK contracts → opens a contract-level collection form (Collection.contractId).
 *  - Single-apartment contracts → opens the per-apartment form directly.
 *  - Multi-apartment DAIRE_BAZLI → a picker (this contract's daireler only), then
 *    the picked apartment's per-Sale collection form.
 * Reuses the shared CollectionDialog (controlled-open) so the form/rate logic is
 * never forked.
 */
export function ContractCollectionButton({
  contractId,
  isOrtak,
  apartments,
}: {
  contractId: string;
  isOrtak: boolean;
  apartments: Apartment[];
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);

  const single = apartments.length === 1;

  function onClick() {
    if (isOrtak) {
      setSelectedSaleId(null);
      setFormOpen(true);
    } else if (single) {
      setSelectedSaleId(apartments[0].saleId);
      setFormOpen(true);
    } else {
      setPickerOpen(true);
    }
  }

  function pick(saleId: string) {
    setSelectedSaleId(saleId);
    setPickerOpen(false);
    setFormOpen(true);
  }

  return (
    <>
      <Button variant="outline" onClick={onClick}>
        <Plus className="h-4 w-4" />
        Tahsilat Ekle
      </Button>

      {/* Daire seçici — çok daireli DAIRE_BAZLI sözleşmeler */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tahsilat için daire seçin</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {apartments.map((a) => (
              <button
                key={a.saleId}
                type="button"
                onClick={() => pick(a.saleId)}
                className="flex w-full items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2.5 text-left text-sm font-medium hover:bg-muted"
              >
                <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                {a.label}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Tahsilat formu — kontrollü CollectionDialog (ORTAK'ta contractId, aksi
          halde seçilen dairenin saleId'si ile). */}
      <CollectionDialog
        saleId={isOrtak ? undefined : selectedSaleId ?? undefined}
        contractId={isOrtak ? contractId : undefined}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSaved={() => {}}
      />
    </>
  );
}
