"use client";

import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import { Money } from "@/components/ui/money";
import { CONTRACT_CURRENCY_SELECTION_ENABLED, EUR } from "@/lib/money";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { SALES_CHANNEL_LABELS, SALES_CHANNELS } from "@/lib/labels";
import {
  planContract,
  isNegotiatedCommission,
  type PlanContractInput,
} from "@/lib/contract/plan";
import { contractFormSchema, type ContractFormValues } from "./contract-schema";
import { createContract } from "./contract-actions";
import { DaireCard, emptyDaire } from "./daire-card";
import { ContractRateFields } from "./contract-rate-fields";
import { BuyersField, withBuyerAdded } from "./buyers-field";
import { InstallmentEditor } from "./installment-editor";
import { CustomerQuickDialog } from "./customer-quick-dialog";
import { AgentQuickDialog } from "./agent-quick-dialog";
import { SalesManagerQuickDialog } from "./sales-manager-quick-dialog";
import { SalesRepMultiSelect } from "./sales-rep-multi-select";
import { ContractSummaryPanel, type ContractSummaryData } from "./contract-summary-panel";
import { StepSection } from "./step-section";
import { Separator } from "@/components/ui/separator";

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
  // MUSAIT | REZERVE (SATILDI seçilebilir listede yer almaz). REZERVE seçilince
  // non-blocking bir uyarı gösterilir.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};
type CustomerOption = { id: string; name: string; phone: string | null };
type AgentOption = { id: string; name: string; firmName: string | null };
type UserOption = { id: string; name: string };

const STEPS = ["sozlesme", "daireler", "odeme", "notlar"] as const;
type StepKey = (typeof STEPS)[number];

const STEP_LABELS: Record<StepKey, string> = {
  sozlesme: "Sözleşme Bilgileri",
  daireler: "Daireler",
  odeme: "Ödeme & Taksit",
  notlar: "Notlar",
};

// Contract-level (non-daire) fields owned by each wizard step.
// NOTE (Part E): per-daire `installments` (stored under `daires.*.installments`)
// are EDITED on the "Ödeme & Taksit" step, NOT the "Daireler" step. They are
// therefore owned by "odeme" — see `ownedFieldNames` below. The previous coarse
// mapping listed the whole `daires` array under "daireler", so a bad/incomplete
// installment entered on the Ödeme step made `getFieldState("daires").error`
// truthy and FALSELY blocked the Daireler step with "Bu adımdaki eksik/hatalı
// alanları doldurun." when every Daireler field was actually valid.
const SOZLESME_FIELDS = [
  "salesChannel",
  "agentId",
  "agencyRepName",
  "initialSalesRepIds",
  "companyAuthorityId",
  "contractDate",
  "currency",
  "buyers",
] as const;

// Per-daire fields OWNED by the "Daireler" step (installments deliberately excluded).
const DAIRE_OWNED_FIELDS = [
  "projectId",
  "apartmentId",
  "listPriceGrossEur",
  "listPriceNetEur",
  "salePriceEur",
  "commissionAmountEur",
  "extraWorksAmountEur",
  "deliveryDelayPenaltyEur",
  "masrafKimOder",
  "apartmentFeatures",
] as const;

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

export function ContractForm({
  projects,
  apartments,
  customers: initialCustomers,
  agents: initialAgents,
  salesReps: initialSalesReps,
  companyAuthorities,
  apartmentFeatureOptions,
  currencyOptions = [EUR],
  showSummary = false,
  onCancel,
  onCreated,
}: {
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  customers: CustomerOption[];
  agents: AgentOption[];
  // Aktif firma kullanıcıları (rol kısıtı yok) — İlk Satış Temsilcisi seçenekleri.
  salesReps: UserOption[];
  companyAuthorities: UserOption[];
  apartmentFeatureOptions: string[];
  /** Sözleşme para birimi seçenekleri (firma kataloğu ∩ TCMB, EUR dahil). */
  currencyOptions?: string[];
  /** Sağda yapışkan "Sözleşme Özeti" paneli — yalnız /satislar/yeni sayfasında
   *  (Hızlı Yeni Satış dialogunda gösterilmez). Yalnız gösterim. */
  showSummary?: boolean;
  onCancel?: () => void;
  // Called after a successful create with the NEW contract's id (the primary
  // navigation target is the Sözleşme Kartı, not a Sale).
  onCreated?: (contractId: string) => void;
}) {
  const router = useRouter();
  const [activeStep, setActiveStep] = useState<StepKey>("sozlesme");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [agents, setAgents] = useState(initialAgents);
  const [salesReps, setSalesReps] = useState(initialSalesReps);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [salesManagerDialogOpen, setSalesManagerDialogOpen] = useState(false);

  const form = useForm<ContractFormValues>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: {
      contractDate: new Date(),
      // Çoklu para birimi: varsayılan EUR; "Sözleşme Para Birimi" ile değiştirilir.
      currency: EUR,
      rateMode: "MERKEZ_BANKASI",
      manualEurTotal: undefined,
      salesChannel: undefined,
      agentId: "",
      agencyRepName: "",
      initialSalesRepIds: [],
      companyAuthorityId: "",
      buyers: [],
      paymentEntryMode: "DAIRE_BAZLI",
      sharedInstallments: [],
      negotiatedCommissionTotalEur: undefined,
      notes: "",
      daires: [emptyDaire()],
    },
  });

  const { fields: daireFields, append: appendDaire, remove: removeDaire } = useFieldArray({
    control: form.control,
    name: "daires",
  });

  const salesChannel = useWatch({ control: form.control, name: "salesChannel" });
  const daires = useWatch({ control: form.control, name: "daires" });
  const paymentEntryMode = useWatch({ control: form.control, name: "paymentEntryMode" });
  const negotiatedTotal = useWatch({ control: form.control, name: "negotiatedCommissionTotalEur" });
  const sharedInstallments = useWatch({ control: form.control, name: "sharedInstallments" });
  // Çoklu para birimi: sözleşme para birimi + kilitli kurun kaynağı (EUR'da kur yok).
  const currency = useWatch({ control: form.control, name: "currency" });
  const rateMode = useWatch({ control: form.control, name: "rateMode" });
  const manualEurTotal = useWatch({ control: form.control, name: "manualEurTotal" });
  const contractDate = useWatch({ control: form.control, name: "contractDate" });

  const isAgentChannel = salesChannel === "ACENTE_ILE";
  const daireCount = daireFields.length;
  const isMulti = daireCount >= 2;
  // ORTAK is only selectable when every daire is in the same project.
  const distinctProjectCount = new Set(
    (daires ?? []).map((d) => d?.projectId).filter(Boolean)
  ).size;
  const ortakAllowed = distinctProjectCount <= 1;
  const effectiveMode =
    isMulti && ortakAllowed ? paymentEntryMode : "DAIRE_BAZLI";
  const showNegotiated = isAgentChannel && isMulti;
  const negotiated = isNegotiatedCommission(salesChannel, daireCount, negotiatedTotal);

  // Clear agent-only data when leaving the ACENTE_ILE channel.
  useEffect(() => {
    if (!isAgentChannel) {
      form.setValue("agentId", "");
      form.setValue("agencyRepName", "");
      form.setValue("negotiatedCommissionTotalEur", undefined);
      (form.getValues("daires") ?? []).forEach((_, i) => {
        form.setValue(`daires.${i}.commissionAmountEur`, 0);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAgentChannel]);

  // Payment mode + negotiated commission are only meaningful for 2+ daires.
  useEffect(() => {
    if (!isMulti) {
      form.setValue("paymentEntryMode", "DAIRE_BAZLI");
      form.setValue("sharedInstallments", []);
      form.setValue("negotiatedCommissionTotalEur", undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMulti]);

  // ORTAK requires a single project — if the daires span multiple projects, snap
  // the mode back to DAIRE_BAZLI (the ORTAK option is also disabled in the UI).
  useEffect(() => {
    if (!ortakAllowed && paymentEntryMode === "ORTAK") {
      form.setValue("paymentEntryMode", "DAIRE_BAZLI");
      form.setValue("sharedInstallments", []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ortakAllowed, paymentEntryMode]);

  // Live plan — the SAME pure logic used at save time — for accurate per-daire
  // sale/commission/base display (including negotiated distribution) + totals.
  const livePlan = planContract({
    salesChannel: (salesChannel ?? "FIRMA_DIREKT") as PlanContractInput["salesChannel"],
    paymentEntryMode: effectiveMode,
    sharedInstallments: (sharedInstallments ?? []).map((s) => ({
      dueDate: s?.dueDate ?? new Date(),
      amountEur: n(s?.amountEur),
    })),
    negotiatedCommissionTotalEur: negotiated ? n(negotiatedTotal) : null,
    daires: (daires ?? []).map((d, i) => ({
      key: String(i),
      listPriceGrossEur: n(d?.listPriceGrossEur),
      listPriceNetEur: n(d?.listPriceNetEur),
      listPriceNetManual: Boolean(d?.listPriceNetManual),
      salePriceEur: n(d?.salePriceEur),
      commissionAmountEur: n(d?.commissionAmountEur),
      installments: (d?.installments ?? []).map((x) => ({
        dueDate: x?.dueDate ?? new Date(),
        amountEur: n(x?.amountEur),
      })),
    })),
  });

  const contractSalePriceTotal = livePlan.daires.reduce((s, d) => s + d.salePriceEur, 0);

  // Sözleşme Özeti paneli (yalnız gösterim): mevcut watch'lar + livePlan'dan.
  // Hiçbir alanı yazmaz ve validasyon tetiklemez.
  const agentIdValue = useWatch({ control: form.control, name: "agentId" });
  const buyersValue = useWatch({ control: form.control, name: "buyers" });
  const summary: ContractSummaryData | null = showSummary
    ? (() => {
        const ccy = currency || EUR;
        const agent = isAgentChannel ? agents.find((a) => a.id === agentIdValue) : undefined;
        const sum = (rows: { amountEur: number }[]) => rows.reduce((s, r) => s + r.amountEur, 0);
        const near = (a: number, b: number) => Math.abs(a - b) < 0.005;
        const ortak = effectiveMode === "ORTAK";
        const installmentTotal = ortak
          ? sum(livePlan.sharedInstallments)
          : livePlan.daires.reduce((s, d) => s + sum(d.installments), 0);
        const installmentCount = ortak
          ? livePlan.sharedInstallments.length
          : livePlan.daires.reduce((s, d) => s + d.installments.length, 0);
        return {
          channelLabel: salesChannel ? SALES_CHANNEL_LABELS[salesChannel] ?? salesChannel : null,
          agentName: agent ? (agent.firmName ? `${agent.name} — ${agent.firmName}` : agent.name) : null,
          contractDate: contractDate ?? null,
          currency: ccy,
          buyers: (buyersValue ?? []).map((b) => ({
            name: customers.find((c) => c.id === b?.customerId)?.name ?? "—",
            percent: b?.ownershipPercent ?? null,
          })),
          daires: livePlan.daires.map((d, i) => {
            const apt = apartments.find((a) => a.id === daires?.[i]?.apartmentId);
            return { label: apt ? `Daire ${apt.unitNo}` : `Daire ${i + 1}`, salePrice: d.salePriceEur };
          }),
          commissionTotal: isAgentChannel
            ? livePlan.daires.reduce((s, d) => s + d.commissionAmountEur, 0)
            : null,
          contractTotal: contractSalePriceTotal,
          manualEurTotal:
            ccy !== EUR && rateMode === "MANUEL" && manualEurTotal != null ? manualEurTotal : null,
          installmentTotal,
          installmentCount,
          installmentsMatch: ortak
            ? near(installmentTotal, contractSalePriceTotal)
            : livePlan.daires.every((d) => near(sum(d.installments), d.salePriceEur)),
        };
      })()
    : null;

  const usedApartmentIds = (daires ?? []).map((d) => d?.apartmentId).filter(Boolean) as string[];

  async function onSubmit(values: ContractFormValues) {
    setIsSubmitting(true);
    const result = await createContract(values);
    setIsSubmitting(false);
    if (!("contractId" in result) || !result.contractId) {
      toast.error(("error" in result && result.error) || "Beklenmeyen bir hata oluştu.");
      return;
    }
    toast.success(
      `Sözleşme oluşturuldu${result.contractNumber ? ` (${result.contractNumber})` : ""}.`
    );
    if (onCreated) {
      onCreated(result.contractId);
      return;
    }
    router.push(`/sozlesmeler/${result.contractId}`);
  }

  // The concrete field names OWNED by a step, at the current daire count. Used
  // both to GATE advancement and to CLEAR other steps' errors (Part E). Per-daire
  // `installments` are attributed to "odeme" (where they're edited), never
  // "daireler" — that mismatch was the false-error bug.
  function ownedFieldNames(step: StepKey): FieldPath<ContractFormValues>[] {
    const daireCount = (form.getValues("daires") ?? []).length;
    if (step === "sozlesme") return [...SOZLESME_FIELDS] as FieldPath<ContractFormValues>[];
    if (step === "notlar") return ["notes"] as FieldPath<ContractFormValues>[];
    if (step === "daireler") {
      const out: string[] = ["negotiatedCommissionTotalEur", "manualEurTotal"];
      for (let i = 0; i < daireCount; i++) {
        for (const df of DAIRE_OWNED_FIELDS) out.push(`daires.${i}.${df}`);
      }
      return out as FieldPath<ContractFormValues>[];
    }
    // odeme: contract-level payment fields + EACH daire's own installment plan.
    const out: string[] = ["paymentEntryMode", "sharedInstallments"];
    for (let i = 0; i < daireCount; i++) out.push(`daires.${i}.installments`);
    return out as FieldPath<ContractFormValues>[];
  }

  function stepHasErrors(step: StepKey): boolean {
    return ownedFieldNames(step).some((name) => !!form.getFieldState(name).error);
  }

  function onInvalid() {
    // Final submit: jump to the FIRST step (in wizard order) that owns an error.
    const step = STEPS.find((s) => stepHasErrors(s));
    if (step) setActiveStep(step);
    toast.error("Lütfen formdaki hataları düzeltin.");
  }

  const activeStepIndex = STEPS.indexOf(activeStep);
  const isLastStep = activeStepIndex === STEPS.length - 1;

  async function goNext() {
    // Validate the WHOLE form, not just this step's fields. The schema has a
    // top-level `.superRefine`, and with such a schema react-hook-form's PARTIAL
    // trigger (`form.trigger([...names])`) returns false but does NOT populate
    // `formState.errors` — so no field message renders and the "Devam" button
    // looked completely dead. A full trigger populates every field's error;
    // advancement is gated on the CURRENT step's OWN fields alone (Part E: this
    // ownership is precise — a bad installment, owned by "odeme", no longer
    // falsely blocks "daireler").
    await form.trigger(undefined, { shouldFocus: true });
    const stepHasError = stepHasErrors(activeStep);
    // The full trigger also flags fields on steps the user hasn't reached yet,
    // which would make the NEXT step mount already red before it's ever touched
    // (form `mode` is the default "onSubmit", so nothing else would clear them).
    // Strip every error owned by OTHER steps so a red/invalid state only appears
    // on the step the user is actually on — never pre-emptively on step entry.
    // Ownership is precise, so this never wipes the current step's own errors.
    // (The final submit re-validates the whole form via handleSubmit.)
    const otherStepFields = STEPS.filter((s) => s !== activeStep).flatMap(
      (s) => ownedFieldNames(s)
    );
    form.clearErrors(otherStepFields);
    if (stepHasError) {
      toast.error("Bu adımdaki eksik/hatalı alanları doldurun.");
      // Scroll the first visible field error into view (custom controls aren't
      // focusable, so shouldFocus alone doesn't move the viewport). Runs after the
      // render that mounts the FormMessage element.
      setTimeout(() => {
        const el = document.querySelector('[data-slot="form-message"]');
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 0);
      return;
    }
    if (!isLastStep) setActiveStep(STEPS[activeStepIndex + 1]);
  }

  function goBack() {
    if (activeStepIndex > 0) setActiveStep(STEPS[activeStepIndex - 1]);
  }

  return (
    <>
      {/* showSummary: iki sütun — solda sihirbaz, sağda yapışkan Sözleşme Özeti.
          Sayfa pencerede kayar; üst bar (h-14 = 3.5rem) sticky → panel onun 1rem
          altında sabitlenir, içerik uzunsa kendi içinde kayar. main'in
          overflow'u yalnız /satislar/yeni'de kaldırılır (bkz. yeni/page.tsx). */}
      <div className="space-y-4">
        {/* Adım şeridi — formun ve özet panelinin ÜSTÜNDE ayrı kartta (V5), bütün
            adımlarda ortak. Tamamlanan adıma dönülebilir; ileri adımlar pasif. */}
        <div className="card-surface px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            {STEPS.map((step, index) => {
              const isActive = step === activeStep;
              const isCompleted = index < activeStepIndex;
              return (
                <Fragment key={step}>
                  {index > 0 && (
                    <span
                      className={`h-px flex-1 ${index <= activeStepIndex ? "bg-primary/50" : "bg-border"}`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveStep(step)}
                    disabled={!isCompleted && !isActive}
                    className="flex shrink-0 items-center gap-2 disabled:cursor-default"
                  >
                    <span
                      className={`flex size-7 items-center justify-center rounded-md border text-xs font-semibold tabular-nums shadow-xs ${
                        isCompleted
                          ? "border-primary bg-primary text-primary-foreground"
                          : isActive
                            ? "border-primary text-primary ring-3 ring-primary/15"
                            : "bg-background text-muted-foreground"
                      }`}
                    >
                      {isCompleted ? <Check className="size-3.5" /> : index + 1}
                    </span>
                    <span
                      className={`hidden text-sm md:inline ${
                        isActive ? "font-medium" : "text-muted-foreground"
                      }`}
                    >
                      {STEP_LABELS[step]}
                    </span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>

        <div
          className={
            summary ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]" : undefined
          }
        >
          <Form {...form}>
            <form
              onSubmit={(e) => {
                if (!isLastStep) {
                  e.preventDefault();
                  void goNext();
                  return;
                }
                form.handleSubmit(onSubmit, onInvalid)(e);
              }}
              className="space-y-4"
            >
              <div className="card-surface overflow-hidden">
                <div className="p-4 sm:p-6">
                  {activeStep === "sozlesme" && (
                    // B/V1 düzeni (yalnız bu adım): her bölümde başlık + açıklama SOLDA,
                    // alanlar SAĞDA 6 kolonluk ızgarada; bölümler ince ayraçla ayrılır.
                    // Yalnız yerleşim — alan adları, handler'lar ve validasyon aynı.
                    // Manuel alanlar (input, select, Combobox/çoklu seçim tetikleyicisi)
                    // Daireler adımındaki gibi: açık temada BEYAZ, koyu temada en koyu zemin.
                    <div className="[&_[data-slot=popover-trigger]]:bg-card [&_[role=combobox]]:bg-card [&_input]:bg-card dark:[&_[data-slot=popover-trigger]]:bg-background dark:[&_[role=combobox]]:bg-background dark:[&_input]:bg-background">
                      <StepSection
                        title="Satış Kanalı"
                        description="Satışın hangi kanaldan yapıldığı. Acenteli satışta acente ve temsilcisi girilir."
                      >
                          <FormField
                            control={form.control}
                            name="salesChannel"
                            render={({ field }) => (
                              <FormItem className="sm:col-span-full">
                                <FormLabel>Satış Kanalı</FormLabel>
                                <Select
                                  value={field.value ?? ""}
                                  onValueChange={(v) => field.onChange(v || undefined)}
                                >
                                  <FormControl>
                                    <SelectTrigger
                                      className="w-full"
                                      onClear={field.value ? () => field.onChange(undefined) : undefined}
                                    >
                                      <SelectValue placeholder="Satış kanalı seçin">
                                        {(v: string) =>
                                          v ? SALES_CHANNEL_LABELS[v] ?? v : "Satış kanalı seçin"
                                        }
                                      </SelectValue>
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {SALES_CHANNELS.map((c) => (
                                      <SelectItem key={c} value={c}>
                                        {SALES_CHANNEL_LABELS[c]}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          {isAgentChannel && (
                            <>
                              <FormField
                                control={form.control}
                                name="agentId"
                                render={({ field }) => (
                                  <FormItem className="sm:col-span-3">
                                    <FormLabel>Acente</FormLabel>
                                    <Combobox
                                      options={agents.map((a) => ({
                                        value: a.id,
                                        label: a.firmName ? `${a.name} — ${a.firmName}` : a.name,
                                      }))}
                                      value={field.value}
                                      onChange={field.onChange}
                                      placeholder="Acente seçin"
                                      searchPlaceholder="Acente ara..."
                                      createNewLabel="Yeni Acente Ekle"
                                      onCreateNew={() => setAgentDialogOpen(true)}
                                    />
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                              <FormField
                                control={form.control}
                                name="agencyRepName"
                                render={({ field }) => (
                                  <FormItem className="sm:col-span-3">
                                    <FormLabel>Acente Temsilcisi (opsiyonel)</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Acente tarafı yetkili kişi"
                                        {...field}
                                        value={field.value ?? ""}
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </>
                          )}
                      </StepSection>
                      <Separator className="my-8" />
                      <StepSection
                        title="Sözleşme"
                        description="Sözleşme tarihi, para birimi ve sözleşmeyi imzalayan taraflar."
                      >
                          <FormField
                            control={form.control}
                            name="contractDate"
                            render={({ field }) => (
                              <FormItem className="sm:col-span-3">
                                <FormLabel>Sözleşme Tarihi</FormLabel>
                                <DatePicker value={field.value} onChange={field.onChange} />
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          {/* Çoklu para birimi: sözleşmenin TEK para birimi. Tüm fiyatlar,
                              taksitler ve masraflar bu birimde girilir; EUR dışında kur
                              "Daireler" adımındaki "Sözleşme Kuru" bölümünde belirlenir. */}
                          {CONTRACT_CURRENCY_SELECTION_ENABLED && currencyOptions.length > 1 && (
                            <FormField
                              control={form.control}
                              name="currency"
                              render={({ field }) => (
                                <FormItem className="sm:col-span-3">
                                  <FormLabel>Sözleşme Para Birimi</FormLabel>
                                  <Select
                                    value={field.value || EUR}
                                    onValueChange={(v) => field.onChange(v || EUR)}
                                  >
                                    <FormControl>
                                      <SelectTrigger className="w-full">
                                        <SelectValue />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      {currencyOptions.map((c) => (
                                        <SelectItem key={c} value={c}>
                                          {c}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}

                          <FormField
                            control={form.control}
                            name="companyAuthorityId"
                            render={({ field }) => (
                              <FormItem className="sm:col-span-full">
                                <FormLabel>Firma Yetkilisi</FormLabel>
                                <Combobox
                                  options={companyAuthorities.map((u) => ({ value: u.id, label: u.name }))}
                                  value={field.value}
                                  onChange={field.onChange}
                                  placeholder="Firma yetkilisi seçin"
                                  searchPlaceholder="Kullanıcı ara..."
                                  emptyText="Firma Kartında 'Firma Yetkilileri' tanımlı değil."
                                />
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="initialSalesRepIds"
                            render={({ field }) => (
                              // Tam satır: seçilen temsilciler kontrolün ÜSTÜNE chip olarak
                              // eklenir; yan yana durursa komşu alanla hizası kayar.
                              <FormItem className="sm:col-span-full">
                                <FormLabel>İlk Satış Temsilcisi</FormLabel>
                                <SalesRepMultiSelect
                                  options={salesReps}
                                  value={field.value ?? []}
                                  onChange={field.onChange}
                                  createNewLabel="Yeni Satış Temsilcisi Ekle"
                                  onCreateNew={() => setSalesManagerDialogOpen(true)}
                                />
                                <p className="text-xs text-muted-foreground">
                                  Sözleşmeyi yapan temsilci. Güncel Satış Temsilcisi bununla aynı
                                  başlar; sonradan Sözleşme Kartı&apos;ndan değiştirilebilir.
                                </p>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                      </StepSection>
                      <Separator className="my-8" />
                      <StepSection
                        title="Alıcılar"
                        description="Sözleşmedeki tüm dairelere uygulanır. Paylar toplamı %100 olmalıdır."
                      >
                          <FormField
                            control={form.control}
                            name="buyers"
                            render={({ field, fieldState }) => (
                              <FormItem className="sm:col-span-full">
                                <FormLabel>Alıcı(lar)</FormLabel>
                                <BuyersField
                                  value={field.value ?? []}
                                  onChange={(next) => {
                                    field.onChange(next);
                                    // "Devam" sonrası kalan eski pay hatası silinir;
                                    // BuyersField güncel hatayı canlı gösterir.
                                    form.clearErrors("buyers");
                                  }}
                                  customers={customers}
                                  onCreateNew={() => setCustomerDialogOpen(true)}
                                  invalid={!!fieldState.error}
                                />
                                <p className="text-xs text-muted-foreground">
                                  Alıcılar sözleşme geneli içindir ve sözleşmedeki tüm dairelere
                                  uygulanır. Farklı bir alıcı grubu için ayrı sözleşme oluşturun.
                                </p>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                      </StepSection>
                    </div>
                  )}

                  {activeStep === "daireler" && (
                    <div className="space-y-4">
                      {daireFields.map((f, index) => (
                        <DaireCard
                          key={f.id}
                          index={index}
                          control={form.control}
                          projects={projects}
                          apartments={apartments}
                          apartmentFeatureOptions={apartmentFeatureOptions}
                          isAgentChannel={isAgentChannel}
                          excludeApartmentIds={usedApartmentIds.filter(
                            (id) => id !== daires?.[index]?.apartmentId
                          )}
                          distributedCommissionEur={
                            negotiated ? livePlan.daires[index]?.commissionAmountEur ?? 0 : null
                          }
                          canRemove={daireFields.length > 1}
                          onRemove={() => removeDaire(index)}
                        />
                      ))}

                      <Button
                        type="button"
                        variant="outline"
                        className="w-full border-dashed"
                        onClick={() => appendDaire(emptyDaire())}
                      >
                        <Plus className="h-4 w-4" />
                        Başka Daire Ekle
                      </Button>

                      {isMulti && (
                        <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-2.5 text-sm">
                          <span className="text-muted-foreground">
                            Toplam {daireCount} daire · Sözleşme Tutarı
                          </span>
                          <span className="font-semibold">
                            <Money value={contractSalePriceTotal} currency={currency || "EUR"} />
                          </span>
                        </div>
                      )}

                      {/* Sözleşme geneli komisyon override — tüm komisyon bilgisi bu adımda. */}
                      {showNegotiated && (
                        <FormField
                          control={form.control}
                          name="negotiatedCommissionTotalEur"
                          render={({ field }) => (
                            <FormItem className="rounded-lg border border-primary/20 bg-primary/5 p-4">
                              <FormLabel>Toplam Komisyon Tutarı — Pazarlıklı (opsiyonel)</FormLabel>
                              <FormControl>
                                <NumberInput
                                  decimals={2}
                                  value={field.value ?? undefined}
                                  onChange={(v) => field.onChange(v)}
                                />
                              </FormControl>
                              <p className="text-xs text-muted-foreground">
                                Girilirse, bu toplam dairelere satış fiyatı oranında dağıtılır ve
                                yukarıdaki her dairenin komisyonu buna göre güncellenir (boş bırakılırsa
                                her dairenin kendi girilen komisyonu kullanılır).
                              </p>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      {/* Sözleşme kuru — yalnız EUR dışı sözleşmede (kur sözleşmeye
                          kilitlenir; daire payları kurdan largest-remainder ile). */}
                      {currency && currency !== "EUR" && (
                        <section className="rounded-lg border p-4">
                          <h3 className="mb-3 text-sm font-semibold">Sözleşme Kuru ({currency})</h3>
                          <ContractRateFields
                            currency={currency}
                            contractDate={contractDate}
                            saleTotal={contractSalePriceTotal}
                            mode={rateMode}
                            manualEurTotal={manualEurTotal}
                            onModeChange={(m) => form.setValue("rateMode", m, { shouldDirty: true })}
                            onManualEurTotalChange={(v) =>
                              form.setValue("manualEurTotal", v, { shouldDirty: true, shouldValidate: true })
                            }
                            manualError={form.formState.errors.manualEurTotal?.message}
                          />
                        </section>
                      )}
                    </div>
                  )}

                  {activeStep === "odeme" && (
                    <div className="space-y-5">
                      {isMulti && (
                        <FormField
                          control={form.control}
                          name="paymentEntryMode"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Ödeme Giriş Modu</FormLabel>
                              <div className="flex flex-wrap gap-2">
                                {(
                                  [
                                    ["DAIRE_BAZLI", "Daire Bazlı", "Her daireye ayrı taksit planı"],
                                    ["ORTAK", "Ortak", "Sözleşme geneli tek taksit planı (tüm daireler için)"],
                                  ] as const
                                ).map(([val, label, hint]) => {
                                  const disabled = val === "ORTAK" && !ortakAllowed;
                                  return (
                                    <button
                                      key={val}
                                      type="button"
                                      disabled={disabled}
                                      onClick={() => field.onChange(val)}
                                      className={`flex-1 rounded-lg border px-3 py-2 text-left text-sm ${
                                        field.value === val
                                          ? "border-primary bg-primary/5"
                                          : "border-border bg-background hover:bg-muted/50"
                                      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
                                    >
                                      <span className="block font-medium">{label}</span>
                                      <span className="block text-xs text-muted-foreground">
                                        {disabled ? "Yalnızca tüm daireler aynı projedeyse" : hint}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}

                      {effectiveMode === "ORTAK" ? (
                        <div className="space-y-3">
                          <div>
                            <p className="text-sm font-medium">Ortak Taksit Planı</p>
                            <p className="text-xs text-muted-foreground">
                              Bu plan sözleşmenin tamamı için tek bir taksit planı olarak
                              kaydedilir (dairelere bölünmez).
                            </p>
                          </div>
                          <Controller
                            control={form.control}
                            name="sharedInstallments"
                            render={({ field }) => (
                              <InstallmentEditor
                                value={field.value ?? []}
                                onChange={field.onChange}
                                matchTarget={contractSalePriceTotal}
                                matchLabel="sözleşme tutarına"
                                currency={currency || "EUR"}
                              />
                            )}
                          />
                        </div>
                      ) : (
                        <div className="space-y-6">
                          {daireFields.map((f, index) => {
                            const apt = apartments.find(
                              (a) => a.id === daires?.[index]?.apartmentId
                            );
                            return (
                              <div key={f.id} className="space-y-3">
                                <p className="text-sm font-medium">
                                  {apt ? `Daire ${apt.unitNo}` : `Daire ${index + 1}`} — Taksit Planı
                                </p>
                                <Controller
                                  control={form.control}
                                  name={`daires.${index}.installments`}
                                  render={({ field }) => (
                                    <InstallmentEditor
                                      value={field.value ?? []}
                                      onChange={field.onChange}
                                      matchTarget={livePlan.daires[index]?.salePriceEur}
                                      currency={currency || "EUR"}
                                    />
                                  )}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {activeStep === "notlar" && (
                    <FormField
                      control={form.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Not</FormLabel>
                          <FormControl>
                            <Textarea rows={6} {...field} value={field.value ?? ""} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (onCancel) {
                      onCancel();
                      return;
                    }
                    router.push("/satislar");
                  }}
                >
                  İptal
                </Button>
                {activeStepIndex > 0 && (
                  <Button type="button" variant="outline" onClick={goBack}>
                    Geri
                  </Button>
                )}
                {isLastStep ? (
                  <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                    {isSubmitting ? "Kaydediliyor..." : "Sözleşmeyi Oluştur"}
                  </Button>
                ) : (
                  <Button type="submit">Devam</Button>
                )}
              </div>
            </form>
          </Form>
          {summary && (
            <ContractSummaryPanel
              data={summary}
              className="lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto lg:overscroll-contain"
            />
          )}
        </div>
      </div>

      <CustomerQuickDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onCreated={(customer) => {
          setCustomers((prev) => [...prev, customer]);
          const current = form.getValues("buyers") ?? [];
          // Aynı otomatik eşit bölüşüm kuralı (seçim kutusundan eklemeyle aynı).
          form.setValue("buyers", withBuyerAdded(current, customer.id), {
            shouldValidate: true,
          });
          setCustomerDialogOpen(false);
        }}
      />
      <AgentQuickDialog
        open={agentDialogOpen}
        onOpenChange={setAgentDialogOpen}
        onCreated={(agent) => {
          setAgents((prev) => [...prev, agent]);
          form.setValue("agentId", agent.id, { shouldValidate: true });
        }}
      />
      <SalesManagerQuickDialog
        open={salesManagerDialogOpen}
        onOpenChange={setSalesManagerDialogOpen}
        onCreated={(created) => {
          setSalesReps((prev) => [...prev, created]);
          form.setValue(
            "initialSalesRepIds",
            [...(form.getValues("initialSalesRepIds") ?? []), created.id],
            { shouldValidate: true },
          );
        }}
      />
    </>
  );
}
