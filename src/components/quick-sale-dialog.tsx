"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ContractForm } from "@/app/(app)/satislar/contract-form";
import { DropdownDensityProvider } from "@/components/dropdown-density";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useKeyboardAwareDialogScroll } from "@/hooks/use-keyboard-aware-dialog-scroll";
import {
  getQuickSaleFormData,
  type QuickSaleFormData,
} from "@/app/(app)/satislar/quick-sale-actions";

type LoadState = "idle" | "loading" | "ready" | "error";

/**
 * Sidebar "Hızlı Yeni Satış Ekle" entry point: opens the same stepped
 * SaleForm used on /satislar/yeni inside a dialog. Option data is fetched
 * on open via a server action; on success we navigate to the new sale.
 */
export function QuickSaleDialog({ trigger }: { trigger: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LoadState>("idle");
  const [data, setData] = useState<QuickSaleFormData | null>(null);
  const isMobile = useIsMobile();
  useKeyboardAwareDialogScroll(open && isMobile);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState("loading");
    setData(null);
    getQuickSaleFormData()
      .then((d) => {
        setData(d);
        setState("ready");
      })
      .catch(() => {
        setData(null);
        setState("error");
      });
  }, [open]);

  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          data-keyboard-aware="true"
          className="compact-forms max-h-[94dvh] overflow-y-auto sm:max-w-4xl"
        >
          <DialogHeader>
            <DialogTitle>Hızlı Yeni Satış Ekle</DialogTitle>
          </DialogHeader>
          {state === "loading" && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Yükleniyor...
            </div>
          )}
          {state === "error" && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Satış formu yüklenemedi. Lütfen tekrar deneyin.
            </p>
          )}
          {state === "ready" && data && (
            <DropdownDensityProvider value="compact">
              <ContractForm
                projects={data.projects}
                apartments={data.apartments}
                customers={data.customers}
                agents={data.agents}
                salesReps={data.users}
                companyAuthorities={data.companyAuthorities}
                apartmentFeatureOptions={data.apartmentFeatureOptions}
                currencyOptions={data.currencyOptions}
                canCreateAgent={data.canCreateAgent}
                onCancel={() => setOpen(false)}
                onCreated={(contractId) => {
                  setOpen(false);
                  router.push(`/sozlesmeler/${contractId}`);
                }}
              />
            </DropdownDensityProvider>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
