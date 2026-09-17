"use client";

import { useState } from "react";
import { useForm, useWatch, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Form, FormLabel } from "@/components/ui/form";
import { planContract, type PlanContractInput } from "@/lib/contract/plan";
import { contractFormSchema, type ContractFormValues } from "./contract-schema";
import { addApartmentToContract } from "./contract-actions";
import { DaireCard } from "./daire-card";
import { InstallmentEditor } from "./installment-editor";

type ProjectOption = { id: string; name: string };
type ApartmentOption = {
  id: string;
  projectId: string;
  unitNo: string;
  type: string;
  floor: number;
  listPriceEur: number | null;
  // MUSAIT | REZERVE (SATILDI listede yer almaz); REZERVE non-blocking uyarır.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};

function n(v: number | undefined | null) {
  return Number.isFinite(v) ? (v as number) : 0;
}

function emptyDaire() {
  return {
    projectId: "",
    apartmentId: "",
    listPriceEur: 0,
    companyDiscountEur: 0,
    agentCommissionDiscountEur: 0,
    extraWorksAmountEur: 0,
    deliveryDelayPenaltyEur: 0,
    masrafKimOder: undefined,
    apartmentFeatures: [] as string[],
    installments: [] as { dueDate: Date; amountEur: number }[],
  };
}

// Compact "Daire Ekle" form used inside the contract-edit dialog. v2: buyers are
// contract-level (the new daire inherits them), so no buyer input here. Commission
// is COMPUTED for the new daire. Installments are only collected for DAIRE_BAZLI
// contracts; in ORTAK mode the new daire joins the shared contract plan.
export function AddDaireForm({
  contractId,
  salesChannel,
  mode,
  projects,
  apartments,
  apartmentFeatureOptions,
  onCancel,
  onAdded,
}: {
  contractId: string;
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
      salesChannel: (salesChannel ?? "FIRMA_DIREKT") as ContractFormValues["salesChannel"],
      agentId: "",
      agencyRepName: "",
      salesRepId: "placeholder",
      salesManagerId: "placeholder",
      companyAuthorityId: "",
      buyers: [{ customerId: "placeholder" }],
      paymentEntryMode: "DAIRE_BAZLI",
      sharedInstallments: [],
      negotiatedCommissionTotalEur: undefined,
      notes: "",
      daires: [emptyDaire()],
    },
  });

  const daire = useWatch({ control: form.control, name: "daires.0" });
  const livePlan = planContract({
    salesChannel: (salesChannel ?? "FIRMA_DIREKT") as PlanContractInput["salesChannel"],
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: null,
    daires: [
      {
        key: "0",
        listPriceEur: n(daire?.listPriceEur),
        companyDiscountEur: n(daire?.companyDiscountEur),
        agentCommissionDiscountEur: n(daire?.agentCommissionDiscountEur),
        installments: [],
      },
    ],
  });
  const computed = livePlan.daires[0] ?? { salePriceEur: 0, commissionAmountEur: 0, basePriceEur: 0 };

  function handleApartmentPicked(_i: number, listPriceEur: number | null) {
    if (listPriceEur != null) {
      form.setValue("daires.0.listPriceEur", listPriceEur, { shouldDirty: true, shouldValidate: true });
    }
  }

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
          negotiated={false}
          excludeApartmentIds={[]}
          computed={computed}
          canRemove={false}
          onRemove={() => {}}
          onApartmentPicked={handleApartmentPicked}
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
                  matchTarget={computed.salePriceEur}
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
