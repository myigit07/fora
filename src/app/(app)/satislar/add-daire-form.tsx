"use client";

import { useState } from "react";
import { useForm, useWatch, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Form, FormLabel } from "@/components/ui/form";
import { contractFormSchema, type ContractFormValues } from "./contract-schema";
import { addApartmentToContract } from "./contract-actions";
import { DaireCard, emptyDaire } from "./daire-card";
import { InstallmentEditor } from "./installment-editor";

type ProjectOption = { id: string; name: string };
type ApartmentOption = {
  id: string;
  projectId: string;
  unitNo: string;
  type: string;
  floor: number;
  listPriceEur: number | null;
  // Daire Kartı liste fiyatının para birimi (sarı uyarı kuralı).
  listPriceCurrency: string;
  // MUSAIT | REZERVE (SATILDI listede yer almaz); REZERVE non-blocking uyarır.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};

function n(v: number | undefined | null) {
  return Number.isFinite(v) ? (v as number) : 0;
}

// Compact "Daire Ekle" form used inside the contract-edit dialog. v2: buyers are
// contract-level (the new daire inherits them), so no buyer input here. Commission
// is the new daire's own MANUAL figure. Installments are only collected for DAIRE_BAZLI
// contracts; in ORTAK mode the new daire joins the shared contract plan.
export function AddDaireForm({
  contractId,
  contractCurrency,
  salesChannel,
  mode,
  projects,
  apartments,
  apartmentFeatureOptions,
  onCancel,
  onAdded,
}: {
  contractId: string;
  contractCurrency: string;
  salesChannel: string | null;
  mode: "DAIRE_BAZLI" | "ORTAK";
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  apartmentFeatureOptions: string[];
  onCancel: () => void;
  onAdded: (newSaleId: string) => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isAgentChannel = salesChannel === "ACENTE_ILE";
  const isOrtak = mode === "ORTAK";

  // A full ContractFormValues shell — only daires[0] is used/submitted; the
  // contract-level fields are placeholders to satisfy the shared DaireCard type.
  const form = useForm<ContractFormValues>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: {
      contractDate: new Date(),
      // DaireCard sarı uyarı kuralı için sözleşmenin gerçek para birimi.
      currency: contractCurrency,
      rateMode: "MERKEZ_BANKASI",
      salesChannel: (salesChannel ?? "FIRMA_DIREKT") as ContractFormValues["salesChannel"],
      agentId: "",
      agencyRepName: "",
      initialSalesRepIds: ["placeholder"],
      companyAuthorityId: "",
      buyers: [{ customerId: "placeholder" }],
      paymentEntryMode: "DAIRE_BAZLI",
      sharedInstallments: [],
      negotiatedCommissionTotalEur: undefined,
      notes: "",
      daires: [emptyDaire()],
    },
  });

  // Installment total is matched against the (manually entered) sale price.
  const salePriceEur = useWatch({ control: form.control, name: "daires.0.salePriceEur" });

  async function onSubmit() {
    const ok = await form.trigger("daires", { shouldFocus: true });
    if (!ok) {
      toast.error("Lütfen daire bilgilerini eksiksiz doldurun.");
      return;
    }
    const value = form.getValues("daires.0");
    setIsSubmitting(true);
    const result = await addApartmentToContract(contractId, value);
    setIsSubmitting(false);
    if (!("success" in result)) {
      toast.error(result.error);
      return;
    }
    toast.success("Daire sözleşmeye eklendi.");
    if (result.saleId) onAdded(result.saleId);
  }

  return (
    <Form {...form}>
      <div className="space-y-4">
        <FormLabel className="text-sm font-semibold">Yeni Daire</FormLabel>
        <DaireCard
          index={0}
          control={form.control}
          projects={projects}
          apartments={apartments}
          apartmentFeatureOptions={apartmentFeatureOptions}
          isAgentChannel={isAgentChannel}
          excludeApartmentIds={[]}
          distributedCommissionEur={null}
          canRemove={false}
          onRemove={() => {}}
        />

        {isOrtak ? (
          <p className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
            Ortak ödemeli sözleşme — yeni daire, sözleşmenin ortak taksit planına dahil olur;
            ayrı taksit girilmez. (Yalnızca aynı projeden daire eklenebilir.)
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium">Taksit Planı</p>
            <Controller
              control={form.control}
              name="daires.0.installments"
              render={({ field }) => (
                <InstallmentEditor
                  value={field.value ?? []}
                  onChange={field.onChange}
                  matchTarget={n(salePriceEur)}
                  currency={contractCurrency}
                />
              )}
            />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Vazgeç
          </Button>
          <Button type="button" onClick={onSubmit} disabled={isSubmitting} loading={isSubmitting}>
            {isSubmitting ? "Ekleniyor..." : "Daireyi Ekle"}
          </Button>
        </div>
      </div>
    </Form>
  );
}
