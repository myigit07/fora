"use client";

import { type Control, useWatch } from "react-hook-form";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { Money } from "@/components/ui/money";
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
import { ApartmentFeatureMultiSelect } from "./apartment-feature-multiselect";
import { type ContractFormValues } from "./contract-schema";

type ProjectOption = { id: string; name: string };
type ApartmentOption = {
  id: string;
  projectId: string;
  unitNo: string;
  type: string;
  floor: number;
  listPriceEur: number | null;
  // MUSAIT | REZERVE (SATILDI seçilebilir listede yer almaz); REZERVE non-blocking uyarır.
  status: "MUSAIT" | "SATILDI" | "REZERVE";
};

export type DaireComputed = {
  salePriceEur: number;
  commissionAmountEur: number;
  basePriceEur: number;
};

export function DaireCard({
  index,
  control,
  projects,
  apartments,
  apartmentFeatureOptions,
  isAgentChannel,
  negotiated,
  excludeApartmentIds,
  computed,
  canRemove,
  onRemove,
  onApartmentPicked,
}: {
  index: number;
  control: Control<ContractFormValues>;
  projects: ProjectOption[];
  apartments: ApartmentOption[];
  apartmentFeatureOptions: string[];
  isAgentChannel: boolean;
  negotiated: boolean;
  excludeApartmentIds: string[];
  computed: DaireComputed;
  canRemove: boolean;
  onRemove: () => void;
  // Auto-fill list price from the Daire Kartı value when an apartment is picked.
  onApartmentPicked: (daireIndex: number, listPriceEur: number | null) => void;
}) {
  const projectId = useWatch({ control, name: `daires.${index}.projectId` });

  const availableApartments = apartments.filter(
    (a) => a.projectId === projectId && !excludeApartmentIds.includes(a.id)
  );

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2.5">
        <span className="text-sm font-semibold">Daire {index + 1}</span>
        {canRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
            Kaldır
          </Button>
        )}
      </div>

      <div className="grid gap-4 p-4 sm:grid-cols-2">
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
                  onApartmentPicked(index, apt?.listPriceEur ?? null);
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

        <FormField
          control={control}
          name={`daires.${index}.listPriceEur`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Liste Fiyatı (€)</FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name={`daires.${index}.companyDiscountEur`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Firma İndirimi (€)</FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {isAgentChannel && !negotiated && (
          <FormField
            control={control}
            name={`daires.${index}.agentCommissionDiscountEur`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Komisyon İndirimi (€)</FormLabel>
                <FormControl>
                  <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormItem>
          <FormLabel>Satış Fiyatı (otomatik)</FormLabel>
          <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm font-semibold tabular-nums">
            <Money value={computed.salePriceEur} />
          </div>
        </FormItem>

        {isAgentChannel ? (
          <FormItem>
            <FormLabel>
              Komisyon Tutarı {negotiated ? "(dağıtılan)" : "(otomatik)"}
            </FormLabel>
            <div className="flex h-8 items-center rounded-lg border bg-muted px-2.5 text-sm">
              <Money value={computed.commissionAmountEur} />
            </div>
          </FormItem>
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
            <Money value={computed.basePriceEur} />
          </div>
        </FormItem>

        <FormField
          control={control}
          name={`daires.${index}.extraWorksAmountEur`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Ek İşler Tutarı (€)</FormLabel>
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
              <FormLabel>Teslim Gecikmesi Ceza Tutarı (€)</FormLabel>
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
      </div>
    </div>
  );
}

export { type ApartmentOption as DaireApartmentOption };
