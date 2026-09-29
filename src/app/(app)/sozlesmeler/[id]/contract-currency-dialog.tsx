"use client";

// "Para birimini değiştir" (çoklu para birimi, Faz 2 commit 9) — iptal edilmemiş
// sözleşmede, seçici açıkken (CONTRACT_CURRENCY_SELECTION_ENABLED) görünür.
// Tahsilat / ek iş tahsilatı / komisyon ödemesi yoksa serbest; varsa kırmızı uyarı
// + silinecek kayıt sayıları + onay kutusu (sunucu da onayı zorunlu tutar).
// Fiyat tutarları aynı rakamlarla kalır; yeni birimin kuru yeniden girilir.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ContractRateFields, type ContractRateMode } from "../../satislar/contract-rate-fields";
import {
  changeContractCurrency,
  getContractCurrencyChangeContext,
} from "../../satislar/contract-actions";

type Counts = { collections: number; extraWorksCollections: number; commissionPayments: number };

export function ContractCurrencyDialog({
  contractId,
  currency,
  contractDate,
  saleTotal,
}: {
  contractId: string;
  /** Mevcut sözleşme para birimi. */
  currency: string;
  contractDate: Date;
  /** Tüm dairelerin (iptaller dahil) Satış Fiyatı toplamı — rakam aynı kalır. */
  saleTotal: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [target, setTarget] = useState<string>("");
  const [mode, setMode] = useState<ContractRateMode>("MERKEZ_BANKASI");
  const [manualEurTotal, setManualEurTotal] = useState<number | undefined>(undefined);
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Açılışta form sıfırlanır; bağlam (seçenekler + sayılar) effect'te yüklenir.
  function openDialog() {
    setLoading(true);
    setContextError(null);
    setTarget("");
    setMode("MERKEZ_BANKASI");
    setManualEurTotal(undefined);
    setConfirmed(false);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    getContractCurrencyChangeContext(contractId).then((r) => {
      if (!active) return;
      setLoading(false);
      if (!r.success) {
        setContextError(r.error ?? "Bilgiler alınamadı.");
        return;
      }
      setOptions(r.currencyOptions);
      setCounts(r.counts);
    });
    return () => {
      active = false;
    };
  }, [open, contractId]);

  const total = counts
    ? counts.collections + counts.extraWorksCollections + counts.commissionPayments
    : 0;
  const needsRate = target !== "" && target !== "EUR";
  const canSave =
    target !== "" &&
    !loading &&
    (total === 0 || confirmed) &&
    (!needsRate || mode === "MERKEZ_BANKASI" || (manualEurTotal ?? 0) > 0);

  async function onSave() {
    setIsSubmitting(true);
    const result = await changeContractCurrency(contractId, {
      currency: target,
      rateMode: mode,
      manualEurTotal: needsRate && mode === "MANUEL" ? manualEurTotal ?? null : null,
      confirmDeletion: confirmed,
    });
    setIsSubmitting(false);
    if (!result.success) {
      toast.error(result.error ?? "Para birimi değiştirilemedi.");
      return;
    }
    toast.success(
      result.deletedCount > 0
        ? `Sözleşme para birimi ${target} olarak değiştirildi; ${result.deletedCount} kayıt silindi.`
        : `Sözleşme para birimi ${target} olarak değiştirildi.`
    );
    setOpen(false);
    router.refresh();
  }

  const countParts = counts
    ? [
        counts.collections > 0 && `${counts.collections} tahsilat`,
        counts.extraWorksCollections > 0 && `${counts.extraWorksCollections} ek iş tahsilatı`,
        counts.commissionPayments > 0 && `${counts.commissionPayments} komisyon ödemesi`,
      ].filter(Boolean)
    : [];

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        Para birimini değiştir
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sözleşme Para Birimini Değiştir</DialogTitle>
            <DialogDescription>
              Mevcut para birimi: {currency}. Fiyat tutarları (satış, liste, komisyon, ek işler,
              masraflar, taksitler) aynı rakamlarla kalır; yalnız para birimi ve sözleşme kuru
              değişir.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Yükleniyor...
            </div>
          ) : contextError ? (
            <p className="text-sm text-danger-text">{contextError}</p>
          ) : (
            <div className="grid gap-4">
              {total > 0 && (
                <div
                  role="alert"
                  className="rounded-lg border border-danger-border bg-danger-bg p-3 text-sm text-danger-text"
                >
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Sözleşme para birimini değiştirirseniz, kayıtlı tüm tahsilatlar silinecektir.
                  </div>
                  <p className="mt-1.5 pl-6">
                    Silinecek kayıtlar: {countParts.join(", ")} (toplam {total} kayıt). Silinen
                    kayıtların özeti log kayıtlarına yazılır.
                  </p>
                  <label className="mt-3 flex items-center gap-2 pl-6 font-medium">
                    <Checkbox
                      checked={confirmed}
                      onCheckedChange={(v) => setConfirmed(v === true)}
                    />
                    Kayıtların silineceğini anladım
                  </label>
                </div>
              )}

              <div className="grid gap-1.5">
                <Label>Yeni Para Birimi</Label>
                <Select value={target} onValueChange={(v) => setTarget(v ?? "")}>
                  <SelectTrigger className="w-full" aria-label="Yeni Para Birimi">
                    <SelectValue placeholder="Para birimi seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {needsRate && (
                <ContractRateFields
                  currency={target}
                  contractDate={contractDate}
                  saleTotal={saleTotal}
                  mode={mode}
                  manualEurTotal={manualEurTotal}
                  onModeChange={setMode}
                  onManualEurTotalChange={setManualEurTotal}
                />
              )}
              {target === "EUR" && (
                <p className="text-sm text-muted-foreground">EUR sözleşmede kur yoktur.</p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              variant={total > 0 ? "destructive" : "default"}
              onClick={onSave}
              disabled={!canSave || isSubmitting}
              loading={isSubmitting}
            >
              {isSubmitting ? "Kaydediliyor..." : "Para birimini değiştir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
