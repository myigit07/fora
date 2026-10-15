"use client";

import { type Control, useFormContext, useWatch } from "react-hook-form";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { EXPENSE_PAYERS, EXPENSE_PAYER_LABELS } from "@/lib/labels";
import { nextListPrices } from "@/lib/contract/pricing";
import { ApartmentFeatureMultiSelect } from "./apartment-feature-multiselect";
import { type ContractFormValues } from "./contract-schema";
import { PricingGroup, SalePricingFields } from "./sale-pricing-fields";
import { EUR, currencySymbol, isListPriceManual } from "@/lib/money";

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
  // MUSAIT | REZERVE (SATILDI seçilebilir listede yer almaz); REZERVE non-blocking uyarır.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};

/** A blank daire line (wizard + "Daire Ekle"). Prices start empty — Liste (Brüt)
 * is filled from the Daire Kartı on apartment pick; Satış/Komisyon are typed. */
export function emptyDaire() {
  return {
    projectId: "",
    apartmentId: "",
    listPriceGrossEur: 0,
    listPriceGrossManual: false,
    listPriceNetEur: 0,
    listPriceNetManual: false,
    salePriceEur: 0,
    commissionAmountEur: 0,
    extraWorksAmountEur: 0,
    deliveryDelayPenaltyEur: 0,
    masrafKimOder: undefined,
    apartmentFeatures: [] as string[],
    installments: [] as { dueDate: Date; amountEur: number }[],
  };
}

export function DaireCard({
  index,
  control,
  projects,
  apartments,
  apartmentFeatureOptions,
  isAgentChannel,
  excludeApartmentIds,
  distributedCommissionEur,
  canRemove,
  onRemove,
}: {
  index: number;
  control: Control<ContractFormValues>;
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  apartmentFeatureOptions: string[];
  isAgentChannel: boolean;
  excludeApartmentIds: string[];
  /** Negotiated-total mode: this daire's distributed commission; null otherwise. */
  distributedCommissionEur: number | null;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { setValue, getValues } = useFormContext<ContractFormValues>();
  const projectId = useWatch({ control, name: `daires.${index}.projectId` });
  const apartmentId = useWatch({ control, name: `daires.${index}.apartmentId` });
  const pickedApartment = apartments.find((a) => a.id === apartmentId);
  // Sözleşme para birimi (formun contract-level alanı; "Sözleşme Para Birimi" seçicisi).
  const contractCurrency = useWatch({ control, name: "currency" }) ?? EUR;

  // Picking an apartment fills Liste Fiyatı (Brüt) from its Daire Kartı value
  // (not manual) — or clears it when the card has no price, so the user types
  // one (then it is manual). Net follows unless it was manually overridden.
  function handleApartmentPicked(listPriceEur: number | null, listPriceCurrency: string | undefined) {
    // Fiyat sayı olarak aynen taşınır (otomatik çevrilmez); para birimi farklıysa
    // mevcut sarı uyarı açılır (isListPriceManual).
    const updates = nextListPrices(
      listPriceEur ?? 0,
      isListPriceManual(false, contractCurrency, listPriceCurrency),
      getValues(`daires.${index}.listPriceNetManual`),
    );
    const opts = { shouldDirty: true, shouldValidate: listPriceEur != null } as const;
    setValue(`daires.${index}.listPriceGrossEur`, updates.listPriceGrossEur, opts);
    setValue(`daires.${index}.listPriceGrossManual`, updates.listPriceGrossManual, opts);
    if (updates.listPriceNetEur !== undefined) {
      setValue(`daires.${index}.listPriceNetEur`, updates.listPriceNetEur, opts);
    }
  }

  const availableApartments = apartments.filter(
    (a) => a.projectId === projectId && !excludeApartmentIds.includes(a.id)
  );

  // Daire bloğu: belirgin başlık şeridi (numara rozeti + "Daire N" + seçili daire
  // bilgisi) ve sol mavi aksan — ardışık daireler birbirine karışmaz. Yalnız
  // nötr gri + tek mavi aksan (anlam yüklü renk yok), açık/koyu temada token'larla.
  return (
    <section
      aria-label={`Daire ${index + 1}`}
      className="relative overflow-hidden rounded-xl border bg-card"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary/70" />
      <div className="flex min-h-14 items-center justify-between gap-3 border-b bg-muted/70 py-2.5 pr-4 pl-5 dark:bg-muted/60">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground tabular-nums">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm leading-tight font-semibold">Daire {index + 1}</p>
            <p className="truncate text-xs text-muted-foreground">
              {pickedApartment
                ? `${pickedApartment.unitNo} · ${pickedApartment.type} · Kat ${pickedApartment.floor}`
                : "Daire seçilmedi"}
            </p>
          </div>
        </div>
        {canRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
            Kaldır
          </Button>
        )}
      </div>

      <div className="grid gap-4 p-4 pl-5 sm:grid-cols-2">
        <FormField
          control={control}
          name={`daires.${index}.projectId`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Proje</FormLabel>
              <Select
                value={field.value}
                onValueChange={(v) => field.onChange(v ?? "")}
              >
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Proje seçin">
                      {(v: string | null) =>
                        v ? projects.find((p) => p.id === v)?.name ?? v : "Proje seçin"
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
          control={control}
          name={`daires.${index}.apartmentId`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Daire</FormLabel>
              <Select
                value={field.value}
                onValueChange={(v) => {
                  field.onChange(v ?? "");
                  const apt = apartments.find((a) => a.id === v);
                  handleApartmentPicked(apt?.listPriceEur ?? null, apt?.listPriceCurrency);
                }}
                disabled={!projectId}
              >
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue
                      placeholder={projectId ? "Daire seçin" : "Önce proje seçin"}
                    >
                      {(v: string | null) => {
                        if (!v) return projectId ? "Daire seçin" : "Önce proje seçin";
                        const apt = apartments.find((a) => a.id === v);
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
                      Seçilebilir daire yok.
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
              {/* Rezerve daire seçilebilir; sadece non-blocking uyarı gösterilir. */}
              {(() => {
                const picked = apartments.find((a) => a.id === field.value);
                if (picked?.status !== "REZERVE") return null;
                return (
                  <div className="mt-1.5 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-text">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Bu daire <strong>rezervedir</strong>. Yine de bu daire için
                      sözleşme oluşturabilirsiniz — emin misiniz?
                    </span>
                  </div>
                );
              })()}
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name={`daires.${index}.apartmentFeatures`}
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

        <SalePricingFields
          prefix={`daires.${index}.`}
          isAgentChannel={isAgentChannel}
          distributedCommissionEur={distributedCommissionEur}
          apartmentListPriceEur={pickedApartment?.listPriceEur ?? null}
          apartmentListPriceCurrency={pickedApartment?.listPriceCurrency}
          contractCurrency={contractCurrency}
        />

        <PricingGroup title="Ek İşler, Ceza ve Masraflar" columns={3} className="sm:col-span-full">
          <FormField
            control={control}
            name={`daires.${index}.extraWorksAmountEur`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Ek İşler Tutarı ({currencySymbol(contractCurrency)})</FormLabel>
                <FormControl>
                  <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={control}
            name={`daires.${index}.deliveryDelayPenaltyEur`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Teslim Gecikmesi Ceza Tutarı ({currencySymbol(contractCurrency)})</FormLabel>
                <FormControl>
                  <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={control}
            name={`daires.${index}.masrafKimOder`}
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
                      onClear={field.value ? () => field.onChange(undefined) : undefined}
                    >
                      <SelectValue placeholder="Belirtilmemiş">
                        {(v: string) => (v ? EXPENSE_PAYER_LABELS[v] ?? v : "Belirtilmemiş")}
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
        </PricingGroup>
      </div>
    </section>
  );
}

export { type ApartmentOption as DaireApartmentOption };
