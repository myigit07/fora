"use client";

// Ortak ödeme formu alanları — tahsilat (CollectionDialog, QuickCollectionDialog),
// komisyon ödemesi ve ek iş tahsilatı. Tutar hesabı SUNUCUDA: önizleme
// previewPayment ile kayıttaki çözücünün aynısını çağırır (src/lib/payments.ts →
// src/lib/money resolvePaymentAmounts), böylece görülen = kaydedilen.
// Bkz. CLAUDE.md "Çoklu para birimi kuralları".
import { useEffect, useRef, useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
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
import { DatePicker } from "@/components/ui/date-picker";
import { Money } from "@/components/ui/money";
import { EUR } from "@/lib/money";
import { PAYMENT_METHOD_LABELS, PAYMENT_RATE_MODE_LABELS } from "@/lib/labels";
import { getPaymentFormContext, previewPayment, type PaymentTarget } from "./actions";
import type { PaymentFormValues } from "./schema";

/** Yeni kayıt için boş form; para birimi bağlam gelince sözleşme birimine ayarlanır. */
export function emptyPaymentValues(): PaymentFormValues {
  return {
    date: new Date(),
    originalCurrency: "",
    originalAmount: 0,
    exchangeRateType: "MERKEZ_BANKASI",
    manualContractAmount: undefined,
    manualAmountEur: undefined,
    paymentMethod: "BANKA",
    notes: "",
  };
}

type Preview =
  | { state: "idle" }
  | { state: "loading" }
  | {
      state: "ok";
      contractAmount: number;
      amountEur: number;
      tcmbStatus: "not-needed" | "ok" | "unavailable";
      /** Manuel Karşılık + EUR dışı sözleşme + TCMB yok → EUR değeri sözleşme kuruyla. */
      eurFromContractRate: boolean;
    }
  | { state: "missing"; message: string; tcmbUnavailable: boolean }
  | { state: "error"; message: string };

export interface PaymentFormContext {
  contractCurrency: string | null;
  currencyOptions: string[];
  contextError: string | null;
  preview: Preview;
  /** TCMB'ye ulaşılamadı (önizlemede görüldü) → elle giriş alanları açılır. */
  tcmbUnavailable: boolean;
}

/**
 * Diyalog açıkken bağlamı (sözleşme para birimi + seçenekler) yükler ve formu
 * izleyip sunucu önizlemesini (debounce) çalıştırır.
 */
export function usePaymentForm(
  form: UseFormReturn<PaymentFormValues>,
  target: PaymentTarget | null,
  open: boolean,
  keepCurrency?: string
): PaymentFormContext {
  const [contractCurrency, setContractCurrency] = useState<string | null>(null);
  const [currencyOptions, setCurrencyOptions] = useState<string[]>([]);
  const [contextError, setContextError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const [tcmbUnavailable, setTcmbUnavailable] = useState(false);
  const requestId = useRef(0);
  const targetKey = target ? ("saleId" in target ? `s:${target.saleId}` : `c:${target.contractId}`) : "";

  useEffect(() => {
    if (!open || !target) {
      // Kapalı diyalog / hedefsiz hızlı giriş: eski bağlam kalmasın.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setContractCurrency(null);
      setCurrencyOptions([]);
      setTcmbUnavailable(false);
      setPreview({ state: "idle" });
      return;
    }
    let cancelled = false;
    setContextError(null);
    getPaymentFormContext(target, keepCurrency).then((r) => {
      if (cancelled) return;
      if (!r.success) {
        setContextError(r.error ?? "Bağlam yüklenemedi.");
        return;
      }
      setContractCurrency(r.contractCurrency);
      setCurrencyOptions(r.currencyOptions);
      // Yeni kayıt: ödeme varsayılan olarak sözleşme para biriminde.
      if (!form.getValues("originalCurrency")) {
        form.setValue("originalCurrency", r.contractCurrency);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetKey, keepCurrency]);

  const date = useWatch({ control: form.control, name: "date" });
  const originalCurrency = useWatch({ control: form.control, name: "originalCurrency" });
  const originalAmount = useWatch({ control: form.control, name: "originalAmount" });
  const exchangeRateType = useWatch({ control: form.control, name: "exchangeRateType" });
  const manualContractAmount = useWatch({ control: form.control, name: "manualContractAmount" });
  const manualAmountEur = useWatch({ control: form.control, name: "manualAmountEur" });

  useEffect(() => {
    if (!open || !target || !contractCurrency || !originalCurrency || !date || !(originalAmount > 0)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreview({ state: "idle" });
      return;
    }
    const id = ++requestId.current;
    setPreview({ state: "loading" });
    const timer = setTimeout(() => {
      const values = form.getValues();
      previewPayment(target, values).then((r) => {
        if (id !== requestId.current) return;
        if ("success" in r && r.success) {
          setTcmbUnavailable(r.tcmbStatus === "unavailable");
          setPreview({
            state: "ok",
            contractAmount: r.contractAmount,
            amountEur: r.amountEur,
            tcmbStatus: r.tcmbStatus,
            eurFromContractRate: r.eurFromContractRate,
          });
        } else if ("missing" in r && r.missing) {
          const unavailable = r.tcmbStatus === "unavailable";
          setTcmbUnavailable(unavailable);
          setPreview({ state: "missing", message: r.missing, tcmbUnavailable: unavailable });
        } else {
          setPreview({ state: "error", message: ("error" in r && r.error) || "Önizleme alınamadı." });
        }
      });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetKey, contractCurrency, date, originalCurrency, originalAmount, exchangeRateType, manualContractAmount, manualAmountEur]);

  return { contractCurrency, currencyOptions, contextError, preview, tcmbUnavailable };
}

export function PaymentFormFields({
  form,
  ctx,
  dateLabel,
}: {
  form: UseFormReturn<PaymentFormValues>;
  ctx: PaymentFormContext;
  dateLabel: string;
}) {
  const originalCurrency = useWatch({ control: form.control, name: "originalCurrency" });
  const exchangeRateType = useWatch({ control: form.control, name: "exchangeRateType" });
  const C = ctx.contractCurrency;
  const O = originalCurrency;
  const differs = !!C && !!O && O !== C;
  // Manuel Karşılık: kullanıcı sözleşme para birimindeki karşılık TUTARINI girer
  // (kur alanı yok). Bu modda formda hiçbir EUR satırı gösterilmez.
  const manualKarsilik = differs && exchangeRateType === "MANUEL";
  // Sözleşme karşılığı elle: Manuel Karşılık ya da (Merkez Bankası modunda) TCMB yok.
  const needContract = differs && (manualKarsilik || ctx.tcmbUnavailable);
  // EUR karşılığı elle: yalnız Merkez Bankası modunda, TCMB yok ve ödeme EUR değil.
  // EUR sözleşmede sözleşme karşılığı zaten EUR'dur — tek alan yeter.
  const needEur =
    !manualKarsilik && !!O && O !== EUR && ctx.tcmbUnavailable && !(C === EUR && needContract);
  const p = ctx.preview;
  // Önizleme kutusu — tutarın kendisini tekrar eden satır gösterilmez:
  // "Sözleşme Karşılığı" yalnız EUR dışı sözleşmede VE ödeme sözleşme biriminden
  // farklıyken; "EUR Karşılığı" yalnız ödeme EUR DEĞİLKEN. Manuel Karşılıkta ikisi de
  // yok (girilen tutar zaten sözleşme karşılığıdır; EUR formda gösterilmez).
  // Gösterilecek satır/mesaj yoksa kutu hiç çizilmez.
  const showContractRow = !manualKarsilik && !!C && C !== EUR && O !== C;
  const showEurRow = !manualKarsilik && O !== EUR;
  const showMissing = p.state === "missing" && !p.tcmbUnavailable;
  const eurFromContractRate = manualKarsilik && p.state === "ok" && p.eurFromContractRate;
  const showTcmbWarning = ctx.tcmbUnavailable && !manualKarsilik;
  const showPreviewBox =
    showContractRow ||
    showEurRow ||
    showTcmbWarning ||
    eurFromContractRate ||
    showMissing ||
    p.state === "error";

  return (
    <>
      {ctx.contextError && <p className="text-sm text-destructive">{ctx.contextError}</p>}
      <FormField
        control={form.control}
        name="date"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{dateLabel}</FormLabel>
            <DatePicker value={field.value} onChange={field.onChange} />
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="originalCurrency"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Para Birimi</FormLabel>
              {/* Her zaman kontrollü (boşken null): para birimi bağlam gelince
                  sonradan atanır; undefined ile başlayan Select kontrolsüz kalır. */}
              <Select value={field.value || null} onValueChange={(v) => v && field.onChange(v)}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seçin">{(v: string | null) => v || "Seçin"}</SelectValue>
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {ctx.currencyOptions.map((c) => (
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
        <FormField
          control={form.control}
          name="originalAmount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Orijinal Tutar</FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {differs && (
        <FormField
          control={form.control}
          name="exchangeRateType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Kur Tipi</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string) => PAYMENT_RATE_MODE_LABELS[v] ?? v}</SelectValue>
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="MERKEZ_BANKASI">Merkez Bankası Kuru</SelectItem>
                  <SelectItem value="MANUEL">Manuel Karşılık</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      {needContract && (
        <FormField
          control={form.control}
          name="manualContractAmount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {manualKarsilik ? `Manuel Karşılık (${C})` : `Sözleşme Para Birimi Karşılığı (${C})`}
              </FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      {needEur && (
        <FormField
          control={form.control}
          name="manualAmountEur"
          render={({ field }) => (
            <FormItem>
              <FormLabel>EUR Karşılığı (elle)</FormLabel>
              <FormControl>
                <NumberInput decimals={2} value={field.value} onChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      {showPreviewBox && (
        <div className="rounded-lg border bg-muted px-3 py-2 text-sm">
          {showContractRow && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Sözleşme Karşılığı ({C})</span>
              <span className="font-semibold">
                {p.state === "ok" ? <Money value={p.contractAmount} currency={C} /> : "—"}
              </span>
            </div>
          )}
          {showEurRow && (
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">EUR Karşılığı</span>
              {p.state === "loading" ? (
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Kur alınıyor...
                </span>
              ) : (
                <span className="font-semibold">
                  {p.state === "ok" ? <Money value={p.amountEur} /> : "—"}
                </span>
              )}
            </div>
          )}
          {showTcmbWarning && (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
              Merkez Bankası kuru alınamadı; karşılığı elle girin. Kayıt manuel olarak işaretlenir.
            </p>
          )}
          {eurFromContractRate && (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
              Merkez Bankası kuruna ulaşılamadı; EUR değeri sözleşme kuruyla hesaplandı.
            </p>
          )}
          {showMissing && <p className="mt-1 text-xs text-muted-foreground">{p.message}</p>}
          {p.state === "error" && <p className="mt-1 text-xs text-destructive">{p.message}</p>}
        </div>
      )}

      <FormField
        control={form.control}
        name="paymentMethod"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Ödeme Yöntemi</FormLabel>
            <Select value={field.value} onValueChange={field.onChange}>
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => PAYMENT_METHOD_LABELS[v] ?? v}</SelectValue>
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="BANKA">Banka</SelectItem>
                <SelectItem value="NAKIT">Nakit</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="notes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Not</FormLabel>
            <FormControl>
              <Textarea {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
