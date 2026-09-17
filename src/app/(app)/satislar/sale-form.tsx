"use client";

import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addMonths } from "date-fns";
import { toast } from "sonner";
import { Check, Layers, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  SALES_CHANNEL_LABELS,
  SALES_CHANNELS,
  EXPENSE_PAYERS,
  EXPENSE_PAYER_LABELS,
} from "@/lib/labels";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/combobox";
import { Money } from "@/components/ui/money";
import { ApartmentFeatureMultiSelect } from "./apartment-feature-multiselect";
import { saleFormSchema, COMMISSION_RATE, type SaleFormValues } from "./sale-schema";
import { createSale, updateSale } from "./actions";
import { CustomerQuickDialog } from "./customer-quick-dialog";
import { AgentQuickDialog } from "./agent-quick-dialog";
import { SalesManagerQuickDialog } from "./sales-manager-quick-dialog";

type ProjectOption = { id: string; name: string };
type ApartmentOption = {
  id: string;
  projectId: string;
  unitNo: string;
  type: string;
  floor: number;
  // Daire Kartı'ndaki Liste Fiyatı (manuel). Daire seçilince Fiyatlandırma
  // adımındaki "Liste Fiyatı" alanına otomatik doldurulur (override edilebilir).
  listPriceEur: number | null;
  // MUSAIT | REZERVE | (mevcut satışın dairesi SATILDI olabilir). REZERVE seçilince
  // non-blocking uyarı gösterilir.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};
type CustomerOption = { id: string; name: string; phone: string | null };
type AgentOption = {
  id: string;
  name: string;
  firmName: string | null;
};
type SalesRepOption = { id: string; name: string };

const STEPS = ["temel", "fiyat", "taksit", "notlar"] as const;
type StepKey = (typeof STEPS)[number];

const STEP_LABELS: Record<StepKey, string> = {
  temel: "Temel Bilgiler",
  fiyat: "Fiyatlandırma",
  taksit: "Taksit Planı",
  notlar: "Notlar",
};

const STEP_FIELDS: Record<StepKey, (keyof SaleFormValues)[]> = {
  temel: [
    "projectId",
    "apartmentId",
    "customerId",
    "agentId",
    "agencyRepName",
    "salesChannel",
    "salesRepId",
    "salesManagerId",
    "companyAuthorityId",
    "contractDate",
    "apartmentFeatures",
  ],
  fiyat: [
    "listPriceEur",
    "companyDiscountEur",
    "agentCommissionDiscountEur",
    "extraWorksAmountEur",
    "deliveryDelayPenaltyEur",
    "masrafKimOder",
  ],
  taksit: ["installments"],
  notlar: ["notes"],
};

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

// Matches the `installments` array cap in sale-schema.ts.
const MAX_INSTALLMENTS = 200;

export function SaleForm({
  saleId,
  contractId,
  initialValues,
  projects,
  apartments,
  customers: initialCustomers,
  agents: initialAgents,
  salesReps,
  salesManagers: initialSalesManagers,
  companyAuthorities,
  apartmentFeatureOptions,
  onCancel,
  onCreated,
}: {
  saleId?: string;
  // Parent Sözleşme of the sale being edited — after save/cancel the form
  // returns to the Sözleşme Kartı (the per-sale Satış Kartı route was removed).
  contractId?: string | null;
  initialValues?: SaleFormValues;
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  customers: CustomerOption[];
  agents: AgentOption[];
  salesReps: SalesRepOption[];
  salesManagers: SalesRepOption[];
  // Firma Yetkilisi seçenekleri — yalnızca firmanın "Firma Yetkilileri" havuzu
  // (CompanySalesContact), tüm kullanıcılar değil.
  companyAuthorities: SalesRepOption[];
  // Active company-scoped "Daire Özellikleri" catalog option names.
  apartmentFeatureOptions: string[];
  // Dialog içinde kullanım (Hızlı Yeni Satış): sayfa yönlendirmesi yerine
  // bu callback'ler çağrılır.
  onCancel?: () => void;
  onCreated?: (saleId: string) => void;
}) {
  const router = useRouter();
  const isEditing = !!saleId;
  const [activeStep, setActiveStep] = useState<StepKey>("temel");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [agents, setAgents] = useState(initialAgents);
  const [salesManagers, setSalesManagers] = useState(initialSalesManagers);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [salesManagerDialogOpen, setSalesManagerDialogOpen] = useState(false);
  // Toplu Taksit Ekle (aylık üretici) paneli.
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkStart, setBulkStart] = useState<Date | undefined>(undefined);
  const [bulkCount, setBulkCount] = useState(12);
  const [bulkAmount, setBulkAmount] = useState(0);

  const form = useForm<SaleFormValues>({
    resolver: zodResolver(saleFormSchema),
    defaultValues: initialValues ?? {
      projectId: "",
      apartmentId: "",
      customerId: "",
      agentId: "",
      agencyRepName: "",
      salesChannel: undefined,
      salesRepId: "",
      salesManagerId: "",
      companyAuthorityId: "",
      contractDate: new Date(),
      listPriceEur: 0,
      companyDiscountEur: 0,
      agentCommissionDiscountEur: 0,
      extraWorksAmountEur: 0,
      deliveryDelayPenaltyEur: 0,
      masrafKimOder: undefined,
      installments: [],
      apartmentFeatures: [],
      notes: "",
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "installments",
  });

  const projectId = useWatch({ control: form.control, name: "projectId" });
  const salesChannel = useWatch({ control: form.control, name: "salesChannel" });
  const listPriceEur = useWatch({ control: form.control, name: "listPriceEur" });
  const companyDiscountEur = useWatch({
    control: form.control,
    name: "companyDiscountEur",
  });
  const agentCommissionDiscountEur = useWatch({
    control: form.control,
    name: "agentCommissionDiscountEur",
  });
  const installments = useWatch({ control: form.control, name: "installments" });

  const availableApartments = apartments.filter((a) => a.projectId === projectId);

  // Commission + acente visibility are driven by the sales channel. Only
  // "Acente İle Satış" shows the Acente / Acente Temsilcisi fields and applies a
  // commission; switching to a direct-sale channel clears any stale agent data.
  const isAgentChannel = salesChannel === "ACENTE_ILE";

  useEffect(() => {
    if (!isAgentChannel) {
      form.setValue("agentId", "");
      form.setValue("agencyRepName", "");
      form.setValue("agentCommissionDiscountEur", 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAgentChannel]);

  function handleProjectChange(value: string, onChange: (value: string) => void) {
    if (value && value !== projectId) {
      form.setValue("apartmentId", "");
    }
    onChange(value);
  }

  // Item 8 — Daire seçilince Liste Fiyatı'nı Daire Kartı'ndaki değerden otomatik
  // doldur. Kullanıcı adım 2'de yine elle değiştirebilir; fiyatı olmayan dairede
  // mevcut değer korunur (üzerine yazma).
  function handleApartmentChange(value: string, onChange: (value: string) => void) {
    onChange(value);
    const apt = apartments.find((a) => a.id === value);
    if (apt?.listPriceEur != null) {
      form.setValue("listPriceEur", apt.listPriceEur, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }

  // Item 9 — Toplu Taksit: başlangıç vadesinden itibaren aydan aya, eşit
  // tutarlı `bulkCount` taksit satırı üretip listeye ekler. Üretilen satırlar
  // tek tek düzenlenebilir/silinebilir (manuel eklemeyle aynı kayıtlar).
  const bulkRemaining = MAX_INSTALLMENTS - fields.length;
  const bulkTotal = n(bulkCount) * n(bulkAmount);
  const bulkValid =
    !!bulkStart &&
    Number.isInteger(bulkCount) &&
    bulkCount >= 1 &&
    bulkCount <= bulkRemaining &&
    bulkAmount > 0;

  function generateBulkInstallments() {
    if (!bulkStart || !bulkValid) return;
    for (let i = 0; i < bulkCount; i++) {
      append({ dueDate: addMonths(bulkStart, i), amountEur: bulkAmount });
    }
    setBulkOpen(false);
    setBulkStart(undefined);
    setBulkAmount(0);
    setBulkCount(12);
  }

  const effectiveCommissionDiscount = isAgentChannel ? n(agentCommissionDiscountEur) : 0;
  const discountTotal = n(companyDiscountEur) + effectiveCommissionDiscount;
  const salePriceEur = n(listPriceEur) - discountTotal;
  const commissionAmountEur = isAgentChannel
    ? n(listPriceEur) * COMMISSION_RATE - effectiveCommissionDiscount
    : 0;
  const basePriceEur = salePriceEur - commissionAmountEur;
  const commissionRatePercentDisplay =
    salePriceEur > 0 ? (commissionAmountEur / salePriceEur) * 100 : 0;
  const installmentsTotal = (installments ?? []).reduce(
    (sum, inst) => sum + n(inst?.amountEur),
    0
  );
  const installmentsMismatch =
    fields.length > 0 && Math.round(installmentsTotal) !== Math.round(salePriceEur);

  async function onSubmit(values: SaleFormValues) {
    setIsSubmitting(true);
    const result = isEditing
      ? await updateSale(saleId!, values)
      : await createSale(values);
    setIsSubmitting(false);

    if (!("saleId" in result) || !result.saleId) {
      toast.error(result.error ?? "Beklenmeyen bir hata oluştu.");
      return;
    }
    toast.success(isEditing ? "Satış güncellendi." : "Satış oluşturuldu.");
    if (onCreated) {
      onCreated(result.saleId);
      return;
    }
    // Editing returns to the parent Sözleşme Kartı; a create (unused now that the
    // wizard owns creation) falls back to the list.
    router.push(contractId ? `/sozlesmeler/${contractId}` : "/satislar");
  }

  function onInvalid(errors: FieldErrors<SaleFormValues>) {
    const errorFields = Object.keys(errors);
    const step = STEPS.find((s) =>
      STEP_FIELDS[s].some((f) => errorFields.includes(f))
    );
    if (step) setActiveStep(step);
    toast.error("Lütfen formdaki hataları düzeltin.");
  }

  const activeStepIndex = STEPS.indexOf(activeStep);
  const isLastStep = activeStepIndex === STEPS.length - 1;

  async function goNext() {
    const isStepValid = await form.trigger(STEP_FIELDS[activeStep], {
      shouldFocus: true,
    });
    if (isStepValid && !isLastStep) {
      setActiveStep(STEPS[activeStepIndex + 1]);
    }
  }

  function goBack() {
    if (activeStepIndex > 0) {
      setActiveStep(STEPS[activeStepIndex - 1]);
    }
  }

  return (
    <>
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
            <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 py-5 sm:gap-4 sm:px-6">
              {STEPS.map((step, index) => {
                const isActive = step === activeStep;
                const isCompleted = index < activeStepIndex;
                return (
                  <Fragment key={step}>
                    {index > 0 && (
                      <div
                        className={`h-[2px] flex-1 ${
                          index <= activeStepIndex ? "bg-primary/40" : "bg-border"
                        }`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveStep(step)}
                      disabled={!isCompleted && !isActive}
                      className="flex shrink-0 items-center gap-3 disabled:cursor-default"
                    >
                      <span
                        className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold ${
                          isActive
                            ? "border-primary bg-background text-primary"
                            : isCompleted
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-muted text-muted-foreground opacity-60"
                        }`}
                      >
                        {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          isActive
                            ? "text-foreground"
                            : isCompleted
                              ? "hidden text-foreground/80 sm:inline"
                              : "hidden text-muted-foreground opacity-60 sm:inline"
                        }`}
                      >
                        {STEP_LABELS[step]}
                      </span>
                    </button>
                  </Fragment>
                );
              })}
            </div>

            <div className="p-4 sm:p-6">
            {activeStep === "temel" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="projectId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Proje</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={(v) =>
                          handleProjectChange(v ?? "", field.onChange)
                        }
                      >
                        <FormControl>
                          <SelectTrigger
                            className="w-full"
                            onClear={
                              field.value
                                ? () => handleProjectChange("", field.onChange)
                                : undefined
                            }
                          >
                            <SelectValue placeholder="Proje seçin">
                              {(v: string | null) =>
                                v
                                  ? projects.find((p) => p.id === v)?.name ?? v
                                  : "Proje seçin"
                              }
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {projects.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="apartmentId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Daire</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={(v) =>
                          handleApartmentChange(v ?? "", field.onChange)
                        }
                        disabled={!projectId}
                      >
                        <FormControl>
                          <SelectTrigger
                            className="w-full"
                            onClear={
                              field.value ? () => field.onChange("") : undefined
                            }
                          >
                            <SelectValue
                              placeholder={
                                projectId ? "Daire seçin" : "Önce proje seçin"
                              }
                            >
                              {(v: string | null) => {
                                if (!v) {
                                  return projectId
                                    ? "Daire seçin"
                                    : "Önce proje seçin";
                                }
                                const apt = availableApartments.find(
                                  (a) => a.id === v
                                );
                                return apt
                                  ? `${apt.unitNo} · ${apt.type} · Kat ${apt.floor}`
                                  : v;
                              }}
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {availableApartments.length === 0 ? (
                            <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                              Müsait daire yok.
                            </div>
                          ) : (
                            availableApartments.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.unitNo} · {a.type} · Kat {a.floor}
                                {a.status === "REZERVE" ? " · Rezerve" : ""}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {/* Rezerve daire seçilebilir; yalnız non-blocking uyarı. */}
                      {availableApartments.find((a) => a.id === field.value)
                        ?.status === "REZERVE" && (
                        <div className="mt-1.5 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-text">
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            Bu daire <strong>rezervedir</strong>. Yine de bu daire
                            için satışa devam edebilirsiniz — emin misiniz?
                          </span>
                        </div>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="customerId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Müşteri</FormLabel>
                      <Combobox
                        options={customers.map((c) => ({
                          value: c.id,
                          label: c.phone ? `${c.name} — ${c.phone}` : c.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Müşteri seçin"
                        searchPlaceholder="Müşteri ara..."
                        createNewLabel="Yeni Müşteri Ekle"
                        onCreateNew={() => setCustomerDialogOpen(true)}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="salesChannel"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Satış Kanalı</FormLabel>
                      <Select
                        value={field.value ?? ""}
                        onValueChange={(v) => field.onChange(v || undefined)}
                      >
                        <FormControl>
                          <SelectTrigger
                            className="w-full"
                            onClear={
                              field.value
                                ? () => field.onChange(undefined)
                                : undefined
                            }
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
                        <FormItem>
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
                        <FormItem>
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

                <FormField
                  control={form.control}
                  name="salesRepId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Satış Sorumlusu</FormLabel>
                      <Combobox
                        options={salesReps.map((rep) => ({
                          value: rep.id,
                          label: rep.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Satış sorumlusu seçin"
                        searchPlaceholder="Kullanıcı ara..."
                        emptyText="Firmada aktif kullanıcı yok."
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="salesManagerId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Satış Temsilcisi</FormLabel>
                      <Combobox
                        options={salesManagers.map((u) => ({
                          value: u.id,
                          label: u.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Satış temsilcisi seçin"
                        searchPlaceholder="Kullanıcı ara..."
                        emptyText="Aktif kullanıcı yok."
                        createNewLabel="Yeni Satış Temsilcisi Ekle"
                        onCreateNew={() => setSalesManagerDialogOpen(true)}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="companyAuthorityId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Firma Yetkilisi</FormLabel>
                      <Combobox
                        options={companyAuthorities.map((u) => ({
                          value: u.id,
                          label: u.name,
                        }))}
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
                  name="contractDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Sözleşme Tarihi</FormLabel>
                      <DatePicker value={field.value} onChange={field.onChange} />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="apartmentFeatures"
                  render={({ field, fieldState }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Daire Özellikleri</FormLabel>
                      <ApartmentFeatureMultiSelect
                        options={apartmentFeatureOptions}
                        value={field.value ?? []}
                        onChange={field.onChange}
                        invalid={!!fieldState.error}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {activeStep === "fiyat" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="listPriceEur"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Liste Fiyatı (€)</FormLabel>
                      <FormControl>
                        <NumberInput
                          decimals={2}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="companyDiscountEur"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Firma İndirimi (€)</FormLabel>
                      <FormControl>
                        <NumberInput
                          decimals={2}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {isAgentChannel && (
                  <FormField
                    control={form.control}
                    name="agentCommissionDiscountEur"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Komisyon İndirimi (€)</FormLabel>
                        <FormControl>
                          <NumberInput
                            decimals={2}
                            value={field.value}
                            onChange={field.onChange}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormItem>
                  <FormLabel>İndirim Tutarı (otomatik)</FormLabel>
                  <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm">
                    <Money value={discountTotal} />
                  </div>
                </FormItem>

                <FormItem>
                  <FormLabel>Satış Fiyatı (otomatik)</FormLabel>
                  <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm font-semibold tabular-nums text-foreground">
                    <Money value={salePriceEur} />
                  </div>
                </FormItem>

                {isAgentChannel ? (
                  <>
                    <FormItem>
                      <FormLabel>Komisyon Tutarı (otomatik)</FormLabel>
                      <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm">
                        <Money value={commissionAmountEur} />
                      </div>
                    </FormItem>

                    <FormItem>
                      <FormLabel>Komisyon Oranı (bilgi amaçlı)</FormLabel>
                      <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm text-muted-foreground">
                        %
                        {commissionRatePercentDisplay.toLocaleString("tr-TR", {
                          maximumFractionDigits: 1,
                        })}
                      </div>
                    </FormItem>
                  </>
                ) : (
                  <FormItem>
                    <FormLabel>Komisyon</FormLabel>
                    <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm text-muted-foreground">
                      Direkt Satış — komisyon uygulanmaz
                    </div>
                  </FormItem>
                )}

                <FormItem>
                  <FormLabel>Baz Fiyat (otomatik)</FormLabel>
                  <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm font-semibold">
                    <Money value={basePriceEur} />
                  </div>
                </FormItem>

                <FormField
                  control={form.control}
                  name="extraWorksAmountEur"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ek İşler Tutarı (€)</FormLabel>
                      <FormControl>
                        <NumberInput
                          decimals={2}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="deliveryDelayPenaltyEur"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Teslim Gecikmesi Ceza Tutarı (€)</FormLabel>
                      <FormControl>
                        <NumberInput
                          decimals={2}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="masrafKimOder"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Masrafları Kim Öder</FormLabel>
                      <Select
                        value={field.value ?? ""}
                        onValueChange={(v) => field.onChange(v || undefined)}
                      >
                        <FormControl>
                          <SelectTrigger
                            className="w-full"
                            onClear={
                              field.value
                                ? () => field.onChange(undefined)
                                : undefined
                            }
                          >
                            <SelectValue placeholder="Belirtilmemiş">
                              {(v: string) =>
                                v ? EXPENSE_PAYER_LABELS[v] ?? v : "Belirtilmemiş"
                              }
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {EXPENSE_PAYERS.map((p) => (
                            <SelectItem key={p} value={p}>
                              {EXPENSE_PAYER_LABELS[p]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {activeStep === "taksit" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    Toplam {fields.length} taksit
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setBulkOpen((v) => !v)}
                    >
                      <Layers className="h-4 w-4" />
                      Toplu Taksit Ekle
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => append({ dueDate: new Date(), amountEur: 0 })}
                    >
                      <Plus className="h-4 w-4" />
                      Taksit Ekle
                    </Button>
                  </div>
                </div>

                {bulkOpen && (
                  <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                    <p className="text-sm font-medium">Toplu Taksit Oluştur</p>
                    <p className="text-xs text-muted-foreground">
                      Başlangıç vadesinden itibaren aydan aya, eşit tutarlı
                      taksitler oluşturulur. Sonrasında her satırı tek tek
                      düzenleyebilirsiniz.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Başlangıç Vadesi
                        </span>
                        <DatePicker value={bulkStart} onChange={setBulkStart} />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Taksit Sayısı
                        </span>
                        <NumberInput
                          decimals={0}
                          value={bulkCount}
                          onChange={(v) => setBulkCount(Math.floor(n(v)))}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Taksit Tutarı (€)
                        </span>
                        <NumberInput
                          decimals={2}
                          value={bulkAmount}
                          onChange={(v) => setBulkAmount(n(v))}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                      <span className="text-sm text-muted-foreground">
                        Toplam (aylık, eşit):{" "}
                        <span className="font-semibold text-foreground">
                          <Money value={bulkTotal} />
                        </span>
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setBulkOpen(false)}
                        >
                          Vazgeç
                        </Button>
                        <Button
                          type="button"
                          disabled={!bulkValid}
                          onClick={generateBulkInstallments}
                        >
                          {bulkCount >= 1 && bulkCount <= bulkRemaining
                            ? `${bulkCount} Taksit Oluştur`
                            : "Taksit Oluştur"}
                        </Button>
                      </div>
                    </div>
                    {bulkCount > bulkRemaining && (
                      <p className="text-xs text-danger-text">
                        En fazla {MAX_INSTALLMENTS} taksit olabilir. Kalan hak:{" "}
                        {Math.max(0, bulkRemaining)}.
                      </p>
                    )}
                  </div>
                )}

                {fields.length > 0 && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Taksit No</TableHead>
                        <TableHead>Vade Tarihi</TableHead>
                        <TableHead>Tutar (€)</TableHead>
                        <TableHead className="w-12" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fields.map((fieldItem, index) => (
                        <TableRow key={fieldItem.id}>
                          <TableCell className="text-muted-foreground">
                            {index + 1}
                          </TableCell>
                          <TableCell>
                            <FormField
                              control={form.control}
                              name={`installments.${index}.dueDate`}
                              render={({ field }) => (
                                <DatePicker
                                  value={field.value}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </TableCell>
                          <TableCell>
                            <FormField
                              control={form.control}
                              name={`installments.${index}.amountEur`}
                              render={({ field, fieldState }) => (
                                <NumberInput
                                  decimals={2}
                                  aria-invalid={!!fieldState.error}
                                  value={field.value}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => remove(index)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}

                <div className="flex items-center justify-between border-t pt-3 text-sm">
                  <span className="text-muted-foreground">Taksit Toplamı</span>
                  <span className="font-semibold">
                    <Money value={installmentsTotal} />
                  </span>
                </div>

                {installmentsMismatch && (
                  <Alert className="border-warning-border bg-warning-bg text-warning-text">
                    <TriangleAlert className="h-4 w-4" />
                    <AlertDescription className="text-warning-text/90">
                      Taksit toplamı (<Money value={installmentsTotal} />) satış
                      fiyatına (<Money value={salePriceEur} />) eşit değil.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}

            {activeStep === "notlar" && (
              <div>
                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Not</FormLabel>
                      <FormControl>
                        <Textarea rows={6} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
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
                router.push(
                  isEditing && contractId ? `/sozlesmeler/${contractId}` : "/satislar"
                );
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
                {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
              </Button>
            ) : (
              <Button type="submit">Devam</Button>
            )}
          </div>
        </form>
      </Form>

      <CustomerQuickDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onCreated={(customer) => {
          setCustomers((prev) => [...prev, { ...customer, phone: null }]);
          form.setValue("customerId", customer.id, { shouldValidate: true });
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
          setSalesManagers((prev) => [...prev, created]);
          form.setValue("salesManagerId", created.id, { shouldValidate: true });
        }}
      />
    </>
  );
}
