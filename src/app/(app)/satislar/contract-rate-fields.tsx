"use client";

// Sözleşme kuru alanları — sihirbaz ("Sözleşme Kuru" bölümü) ve Sözleşme Kartı
// "Kuru düzenle" diyaloğu bu TEK bileşeni kullanır. Yalnız EUR dışı sözleşmede
// anlamlıdır (EUR'da kur yoktur). Önizleme sunucuda, kayıttaki çözücünün aynısıyla
// (previewContractRate → src/lib/contract-rate.ts resolveContractRate).
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Money } from "@/components/ui/money";
import { toEur } from "@/lib/money";
import { previewContractRate } from "./contract-actions";

export type ContractRateMode = "MERKEZ_BANKASI" | "MANUEL";

const MODE_LABELS: Record<ContractRateMode, string> = {
  MERKEZ_BANKASI: "Merkez Bankası Kuru",
  MANUEL: "Manuel (EUR karşılığı)",
};

type Preview =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; rateLabel: string | null; rateDate: string | null; eurRate: number }
  | { state: "error"; message: string };

export function ContractRateFields({
  currency,
  contractDate,
  saleTotal,
  mode,
  manualEurTotal,
  onModeChange,
  onManualEurTotalChange,
  manualError,
}: {
  currency: string;
  contractDate: Date | undefined;
  /** Tüm dairelerin (iptaller dahil) Satış Fiyatı toplamı, sözleşme biriminde. */
  saleTotal: number;
  mode: ContractRateMode;
  manualEurTotal: number | undefined;
  onModeChange: (mode: ContractRateMode) => void;
  onManualEurTotalChange: (value: number | undefined) => void;
  manualError?: string;
}) {
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const req = useRef(0);

  useEffect(() => {
    const ready =
      !!contractDate && saleTotal > 0 && (mode === "MERKEZ_BANKASI" || (manualEurTotal ?? 0) > 0);
    if (!ready) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreview({ state: "idle" });
      return;
    }
    const id = ++req.current;
    setPreview({ state: "loading" });
    const t = setTimeout(() => {
      previewContractRate({
        currency,
        rateMode: mode,
        contractDate: contractDate!,
        saleTotal,
        manualEurTotal: mode === "MANUEL" ? manualEurTotal : null,
      }).then((r) => {
        if (id !== req.current) return;
        if (r.success) {
          setPreview({ state: "ok", rateLabel: r.rateLabel, rateDate: r.rateDate, eurRate: r.eurRate });
        } else {
          setPreview({ state: "error", message: r.error ?? "Kur alınamadı." });
        }
      });
    }, 350);
    return () => clearTimeout(t);
  }, [currency, contractDate, saleTotal, mode, manualEurTotal]);

  const eurEquivalent =
    preview.state === "ok" ? toEur(saleTotal, preview.eurRate) : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Kur Tipi</span>
          <Select value={mode} onValueChange={(v) => v && onModeChange(v as ContractRateMode)}>
            <SelectTrigger className="w-full" aria-label="Kur Tipi">
              <SelectValue>{(v: string) => MODE_LABELS[v as ContractRateMode] ?? v}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MERKEZ_BANKASI">{MODE_LABELS.MERKEZ_BANKASI}</SelectItem>
              <SelectItem value="MANUEL">{MODE_LABELS.MANUEL}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {mode === "MANUEL" && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium" htmlFor="manual-eur-total">
              Satış Fiyatı&apos;nın EUR Karşılığı
            </label>
            <NumberInput
              id="manual-eur-total"
              decimals={2}
              value={manualEurTotal}
              onChange={(v) => onManualEurTotalChange(Number.isFinite(v) && v > 0 ? v : undefined)}
            />
            {manualError && <p className="text-xs text-destructive">{manualError}</p>}
          </div>
        )}
      </div>

      <div className="rounded-lg border bg-muted px-3 py-2 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Sözleşme Kuru</span>
          {preview.state === "loading" ? (
            <span className="flex items-center gap-1 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Kur alınıyor...
            </span>
          ) : preview.state === "ok" ? (
            <span className="font-money font-semibold">
              {preview.rateLabel}
              {mode === "MERKEZ_BANKASI" && preview.rateDate && (
                <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">
                  · TCMB · {preview.rateDate.split("-").reverse().join(".")}
                </span>
              )}
            </span>
          ) : (
            <span>—</span>
          )}
        </div>
        {eurEquivalent != null && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Satış Fiyatı Toplamı (EUR)</span>
            <Money value={eurEquivalent} className="font-semibold" />
          </div>
        )}
        {preview.state === "error" && (
          <p className="mt-1 text-xs text-destructive">{preview.message}</p>
        )}
      </div>
    </div>
  );
}
