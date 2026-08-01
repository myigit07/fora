"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { formatEUR } from "@/lib/format";
import { saleFormSchema, COMMISSION_RATE, type SaleFormValues } from "./sale-schema";
import { createSale, updateSale } from "./actions";
import { CustomerQuickDialog } from "./customer-quick-dialog";
import { AgentQuickDialog } from "./agent-quick-dialog";

type ProjectOption = { id: string; name: string };
type ApartmentOption = {
  id: string;
  projectId: string;
  unitNo: string;
  type: string;
  floor: number;
};
type CustomerOption = { id: string; name: string; phone: string | null };
type AgentOption = {
  id: string;
  name: string;
  firmName: string | null;
};
type SalesRepOption = { id: string; name: string };

const TABS = ["temel", "fiyat", "taksit", "notlar"] as const;
type TabKey = (typeof TABS)[number];

const TAB_LABELS: Record<TabKey, string> = {
  temel: "Temel Bilgiler",
  fiyat: "Fiyatlandırma",
  taksit: "Taksit Planı",
  notlar: "Notlar",
};

const TAB_FIELDS: Record<TabKey, string[]> = {
  temel: [
    "projectId",
    "apartmentId",
    "customerId",
    "agentId",
    "salesRepId",
    "salesManagerId",
    "contractDate",
  ],
  fiyat: [
    "listPriceEur",
    "companyDiscountEur",
    "agentCommissionDiscountEur",
    "extraWorksAmountEur",
  ],
  taksit: ["installments"],
  notlar: ["notes"],
};

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

export function SaleForm({
  saleId,
  initialValues,
  projects,
  apartments,
  customers: initialCustomers,
  agents: initialAgents,
  salesReps,
  salesManagers,
}: {
  saleId?: string;
  initialValues?: SaleFormValues;
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  customers: CustomerOption[];
  agents: AgentOption[];
  salesReps: SalesRepOption[];
  salesManagers: SalesRepOption[];
}) {
  const router = useRouter();
  const isEditing = !!saleId;
  const [activeTab, setActiveTab] = useState<TabKey>("temel");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [agents, setAgents] = useState(initialAgents);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);

  const form = useForm<SaleFormValues>({
    resolver: zodResolver(saleFormSchema),
    defaultValues: initialValues ?? {
      projectId: "",
      apartmentId: "",
      customerId: "",
      agentId: undefined,
      salesRepId: "",
      salesManagerId: "",
      contractDate: new Date(),
      listPriceEur: 0,
      companyDiscountEur: 0,
      agentCommissionDiscountEur: 0,
      extraWorksAmountEur: 0,
      installments: [],
      notes: "",
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "installments",
  });

  const projectId = useWatch({ control: form.control, name: "projectId" });
  const agentId = useWatch({ control: form.control, name: "agentId" });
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

  useEffect(() => {
    if (!agentId) {
      form.setValue("agentCommissionDiscountEur", 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  function handleProjectChange(value: string, onChange: (value: string) => void) {
    if (value && value !== projectId) {
      form.setValue("apartmentId", "");
    }
    onChange(value);
  }

  const hasAgent = !!agentId;
  const effectiveCommissionDiscount = hasAgent ? n(agentCommissionDiscountEur) : 0;
  const discountTotal = n(companyDiscountEur) + effectiveCommissionDiscount;
  const salePriceEur = n(listPriceEur) - discountTotal;
  const commissionAmountEur = hasAgent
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
    router.push(`/satislar/${result.saleId}`);
  }

  function onInvalid(errors: FieldErrors<SaleFormValues>) {
    const errorFields = Object.keys(errors);
    const tab = TABS.find((t) =>
      TAB_FIELDS[t].some((f) => errorFields.includes(f))
    );
    if (tab) setActiveTab(tab);
    toast.error("Lütfen formdaki hataları düzeltin.");
  }

  return (
    <>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, onInvalid)}
          className="space-y-4"
        >
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
            <TabsList>
              {TABS.map((tab) => (
                <TabsTrigger key={tab} value={tab}>
                  {TAB_LABELS[tab]}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="temel">
              <div className="grid gap-4 card-surface p-4 sm:grid-cols-2">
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
                          <SelectTrigger className="w-full">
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
                        onValueChange={field.onChange}
                        disabled={!projectId}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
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
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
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
                  name="agentId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Emlakçı (opsiyonel)</FormLabel>
                      <Combobox
                        options={agents.map((a) => ({
                          value: a.id,
                          label: a.firmName ? `${a.name} — ${a.firmName}` : a.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Emlakçı seçin"
                        searchPlaceholder="Emlakçı ara..."
                        createNewLabel="Yeni Emlakçı Ekle"
                        onCreateNew={() => setAgentDialogOpen(true)}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="salesRepId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Satış Temsilcisi (opsiyonel)</FormLabel>
                      <Combobox
                        options={salesReps.map((rep) => ({
                          value: rep.id,
                          label: rep.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Satış temsilcisi seçin"
                        searchPlaceholder="Temsilci ara..."
                        emptyText="Satış rolünde kullanıcı yok."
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
                      <FormLabel>Satış Sorumlusu (opsiyonel)</FormLabel>
                      <Combobox
                        options={salesManagers.map((u) => ({
                          value: u.id,
                          label: u.name,
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Satış sorumlusu seçin"
                        searchPlaceholder="Sorumlu ara..."
                        emptyText="Aktif kullanıcı yok."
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
              </div>
            </TabsContent>

            <TabsContent value="fiyat">
              <div className="grid gap-4 card-surface p-4 sm:grid-cols-2">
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
                {hasAgent && (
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
                    {formatEUR(discountTotal)}
                  </div>
                </FormItem>

                <FormItem>
                  <FormLabel>Satış Fiyatı (otomatik)</FormLabel>
                  <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm font-semibold text-primary">
                    {formatEUR(salePriceEur)}
                  </div>
                </FormItem>

                {hasAgent ? (
                  <>
                    <FormItem>
                      <FormLabel>Komisyon Tutarı (otomatik)</FormLabel>
                      <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm">
                        {formatEUR(commissionAmountEur)}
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
                    {formatEUR(basePriceEur)}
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
              </div>
            </TabsContent>

            <TabsContent value="taksit">
              <div className="space-y-4 card-surface p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Toplam {fields.length} taksit
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => append({ dueDate: new Date(), amountEur: 0 })}
                  >
                    <Plus className="h-4 w-4" />
                    Taksit Ekle
                  </Button>
                </div>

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
                    {formatEUR(installmentsTotal)}
                  </span>
                </div>

                {installmentsMismatch && (
                  <Alert className="border-amber-300 bg-amber-50 text-amber-900">
                    <TriangleAlert className="h-4 w-4" />
                    <AlertDescription className="text-amber-900/90">
                      Taksit toplamı ({formatEUR(installmentsTotal)}) satış
                      fiyatına ({formatEUR(salePriceEur)}) eşit değil.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </TabsContent>

            <TabsContent value="notlar">
              <div className="card-surface p-4">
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
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                router.push(isEditing ? `/satislar/${saleId}` : "/satislar")
              }
            >
              İptal
            </Button>
            <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
              {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
            </Button>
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
    </>
  );
}
