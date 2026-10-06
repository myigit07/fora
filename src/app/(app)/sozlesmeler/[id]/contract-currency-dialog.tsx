"use client";

// "Para birimini değiştir" (çoklu para birimi) — iptal edilmemiş sözleşmede,
// seçici açıkken (CONTRACT_CURRENCY_SELECTION_ENABLED) görünür.
// Tutarlar ASLA kurla çevrilmez ve aynı rakamla da taşınmaz: daire başına yeni
// Satış Fiyatı + Liste Fiyatı (Brüt) (+ manuelse Net, Komisyon / pazarlıklı
// toplam, ek işler, ceza, masraf kalemleri) yeni birimde girilir. Taksitler yeni/
// eski Satış Fiyatı oranıyla ölçeklenmiş ÖNİZLEME olarak gelir (yuvarlama farkı
// son taksitte), kullanıcı düzenleyebilir. Silinecek tahsilat / ek iş tahsilatı /
// komisyon ödemesi tek tek listelenir + onay kutusu. Doğrulama istemci ve sunucuda
// aynı modülle (src/lib/contract/currency-change.ts).
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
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
import { Money } from "@/components/ui/money";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { calcListPriceNet, derivePricing } from "@/lib/contract/pricing";
import { distributeByPriceRatio } from "@/lib/contract/distribute";
import {
  scaleInstallments,
  sumMoney,
  validateCurrencyChange,
  type CurrencyChangeInput,
  type CurrencyChangeShape,
} from "@/lib/contract/currency-change";
import { formatPercent } from "@/lib/format";
import { ContractRateFields, type ContractRateMode } from "../../satislar/contract-rate-fields";
import {
  changeContractCurrency,
  getContractCurrencyChangeContext,
} from "../../satislar/contract-actions";

type Context = Extract<Awaited<ReturnType<typeof getContractCurrencyChangeContext>>, { success: true }>;
type SaleCtx = Context["sales"][number];
type SaleValues = {
  salePrice?: number;
  listPriceGross?: number;
  listPriceNet?: number;
  commissionAmount?: number;
  extraWorksAmount?: number;
  deliveryDelayPenalty?: number;
};

const SHARED = "__shared__";
const num = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("tr-TR");

function MoneyField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  hint?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-sm">{label}</Label>
      <NumberInput
        aria-label={label}
        decimals={2}
        emptyAsNaN
        value={value}
        onChange={(v) => onChange(num(v))}
      />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function ContractCurrencyDialog({
  contractId,
  currency,
  contractDate,
}: {
  contractId: string;
  /** Mevcut sözleşme para birimi. */
  currency: string;
  contractDate: Date;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [ctx, setCtx] = useState<Context | null>(null);
  const [target, setTarget] = useState<string>("");
  const [mode, setMode] = useState<ContractRateMode>("MERKEZ_BANKASI");
  const [manualEurTotal, setManualEurTotal] = useState<number | undefined>(undefined);
  const [values, setValues] = useState<Record<string, SaleValues>>({});
  const [negotiatedTotal, setNegotiatedTotal] = useState<number | undefined>(undefined);
  const [expenses, setExpenses] = useState<Record<string, number | undefined>>({});
  // Elle düzenlenmiş taksit grupları (daire id'si ya da ORTAK); null = oranla önizleme.
  const [overrides, setOverrides] = useState<Record<string, number[] | null>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Açılışta form sıfırlanır; bağlam effect'te yüklenir.
  function openDialog() {
    setLoading(true);
    setContextError(null);
    setCtx(null);
    setTarget("");
    setMode("MERKEZ_BANKASI");
    setManualEurTotal(undefined);
    setValues({});
    setNegotiatedTotal(undefined);
    setExpenses({});
    setOverrides({});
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
      setCtx(r);
    });
    return () => {
      active = false;
    };
  }, [open, contractId]);

  const isOrtak = ctx?.paymentEntryMode === "ORTAK";
  const negotiated = ctx?.negotiatedCommissionTotal != null;
  const setSale = (saleId: string, patch: SaleValues) =>
    setValues((prev) => ({ ...prev, [saleId]: { ...prev[saleId], ...patch } }));

  const newSaleTotal = ctx ? sumMoney(ctx.sales.map((s) => values[s.saleId]?.salePrice ?? 0)) : 0;
  const allPricesEntered = !!ctx && ctx.sales.every((s) => (values[s.saleId]?.salePrice ?? 0) > 0);

  // Taksit önizlemesi: elle düzenlenmediyse eski tutarlar yeni/eski Satış Fiyatı
  // oranıyla ölçeklenir (ORTAK: toplam oranla); fiyat girilmeden önizleme yok.
  function previewOf(key: string, old: number[], newTotal: number | undefined): number[] | null {
    const o = overrides[key];
    if (o) return o;
    if (!newTotal || newTotal <= 0) return null;
    return scaleInstallments(old, newTotal);
  }

  // Pazarlıklı toplam komisyonun yeni fiyatlarla dağılımı (yalnız gösterim; sunucu aynısını yapar).
  const negotiatedShares = useMemo(() => {
    if (!ctx || !negotiated || negotiatedTotal == null || !allPricesEntered) return null;
    return new Map(
      distributeByPriceRatio(
        negotiatedTotal,
        ctx.sales.map((s) => ({ id: s.saleId, priceEur: values[s.saleId]?.salePrice ?? 0 }))
      ).map((x) => [x.id, x.amountEur])
    );
  }, [ctx, negotiated, negotiatedTotal, allPricesEntered, values]);

  const shape: CurrencyChangeShape | null = ctx
    ? {
        paymentEntryMode: ctx.paymentEntryMode,
        negotiated,
        sales: ctx.sales.map((s) => ({
          saleId: s.saleId,
          label: s.unitNo,
          isAgentChannel: s.isAgentChannel,
          listPriceNetManual: s.listPriceNetManual,
          extraWorksAmount: s.extraWorksAmount,
          deliveryDelayPenalty: s.deliveryDelayPenalty,
          installmentIds: s.installments.map((i) => i.id),
        })),
        sharedInstallmentIds: ctx.sharedInstallments.map((i) => i.id),
        expenseItemIds: ctx.expenseItems.map((e) => e.id),
      }
    : null;

  const input: CurrencyChangeInput | null = ctx
    ? {
        sales: ctx.sales.map((s) => {
          const v = values[s.saleId] ?? {};
          const plan = previewOf(s.saleId, s.installments.map((i) => i.amount), v.salePrice) ?? [];
          return {
            saleId: s.saleId,
            salePrice: v.salePrice ?? 0,
            listPriceGross: v.listPriceGross ?? 0,
            listPriceNet: s.listPriceNetManual ? v.listPriceNet ?? null : null,
            commissionAmount: s.isAgentChannel && !negotiated ? v.commissionAmount ?? null : null,
            extraWorksAmount: s.extraWorksAmount !== 0 ? v.extraWorksAmount ?? null : null,
            deliveryDelayPenalty: s.deliveryDelayPenalty !== 0 ? v.deliveryDelayPenalty ?? null : null,
            installments: s.installments.map((i, idx) => ({ id: i.id, amount: plan[idx] ?? 0 })),
          };
        }),
        sharedInstallments: (() => {
          const plan =
            previewOf(SHARED, ctx.sharedInstallments.map((i) => i.amount), allPricesEntered ? newSaleTotal : undefined) ?? [];
          return ctx.sharedInstallments.map((i, idx) => ({ id: i.id, amount: plan[idx] ?? 0 }));
        })(),
        negotiatedCommissionTotal: negotiated ? negotiatedTotal ?? null : null,
        expenseItems: ctx.expenseItems.map((e) => ({ id: e.id, amount: expenses[e.id] ?? 0 })),
      }
    : null;

  const validationError = shape && input ? validateCurrencyChange(shape, input) : null;
  const deletionCount = ctx?.deletions.length ?? 0;
  const commissionDeletions = ctx?.deletions.filter((x) => x.kind === "Komisyon Ödemesi").length ?? 0;
  const needsRate = target !== "" && target !== "EUR";
  const canSave =
    !!ctx &&
    target !== "" &&
    !validationError &&
    (deletionCount === 0 || confirmed) &&
    (!needsRate || mode === "MERKEZ_BANKASI" || (manualEurTotal ?? 0) > 0);

  async function onSave() {
    if (!input) return;
    setIsSubmitting(true);
    const result = await changeContractCurrency(contractId, {
      ...input,
      currency: target,
      rateMode: mode,
      manualEurTotal: needsRate && mode === "MANUEL" ? manualEurTotal : undefined,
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

  const ccy = target || currency;

  // Düz render fonksiyonları (bileşen DEĞİL): render içinde tanımlı bileşen her
  // tuşta yeniden bağlanır ve girişlerin odağı kaybolurdu.
  function renderInstallmentPreview(
    groupKey: string,
    title: string,
    rows: { id: string; no: number; dueDate: string; amount: number }[],
    newTotal: number | undefined
  ) {
    if (rows.length === 0) return null;
    const plan = previewOf(groupKey, rows.map((r) => r.amount), newTotal);
    const total = plan ? sumMoney(plan) : 0;
    const matches = plan != null && newTotal != null && Math.round(total * 100) === Math.round(newTotal * 100);
    return (
      <div className="rounded-lg border p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{title}</span>
          {overrides[groupKey] && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setOverrides((p) => ({ ...p, [groupKey]: null }))}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Orana göre yeniden hesapla
            </Button>
          )}
        </div>
        {!plan ? (
          <p className="text-xs text-muted-foreground">
            Önizleme için önce yeni Satış Fiyatı&apos;nı girin.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-[2.5rem_1fr_1fr_1.3fr] items-center gap-x-2 gap-y-1 text-sm">
              <span className="text-xs font-medium text-muted-foreground">No</span>
              <span className="text-xs font-medium text-muted-foreground">Vade Tarihi</span>
              <span className="text-right text-xs font-medium text-muted-foreground">Eski ({currency})</span>
              <span className="text-right text-xs font-medium text-muted-foreground">Yeni ({ccy})</span>
              {rows.map((r, idx) => (
                <div key={r.id} className="contents">
                  <span>{r.no}</span>
                  <span>{fmtDate(r.dueDate)}</span>
                  <Money value={r.amount} currency={currency} className="text-right text-muted-foreground" />
                  <NumberInput
                    aria-label={`Taksit ${r.no} yeni tutar`}
                    className="h-8 text-right"
                    decimals={2}
                    value={plan[idx]}
                    onChange={(v) => {
                      const nextPlan = [...plan];
                      nextPlan[idx] = Number.isFinite(v) ? v : 0;
                      setOverrides((p) => ({ ...p, [groupKey]: nextPlan }));
                    }}
                  />
                </div>
              ))}
            </div>
            <p className={matches ? "mt-2 text-xs text-muted-foreground" : "mt-2 text-xs text-danger-text"}>
              Taksit toplamı <Money value={total} currency={ccy} />
              {newTotal != null && (
                <>
                  {" "}
                  — {matches ? "Satış Fiyatı'na eşit" : "Satış Fiyatı'na eşit değil"} (
                  <Money value={newTotal} currency={ccy} />)
                </>
              )}
            </p>
          </>
        )}
      </div>
    );
  }

  function renderSaleBlock(s: SaleCtx) {
    const v = values[s.saleId] ?? {};
    const net = s.listPriceNetManual ? v.listPriceNet : v.listPriceGross != null ? calcListPriceNet(v.listPriceGross) : undefined;
    const commission = !s.isAgentChannel
      ? 0
      : negotiated
        ? negotiatedShares?.get(s.saleId)
        : v.commissionAmount;
    const derived =
      v.salePrice != null && v.listPriceGross != null && net != null && commission != null
        ? derivePricing({
            listPriceGrossEur: v.listPriceGross,
            listPriceNetEur: net,
            salePriceEur: v.salePrice,
            commissionAmountEur: commission,
          })
        : null;
    const was = (n: number) => (
      <>
        Eski: <Money value={n} currency={currency} />
      </>
    );
    return (
      <div key={s.saleId} className="space-y-3 rounded-lg border p-3">
        <div className="text-sm font-semibold">{s.label}</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MoneyField
            label={`Satış Fiyatı (${ccy})`}
            value={v.salePrice}
            onChange={(x) => setSale(s.saleId, { salePrice: x })}
            hint={was(s.salePrice)}
          />
          <MoneyField
            label={`Liste Fiyatı (Brüt) (${ccy})`}
            value={v.listPriceGross}
            onChange={(x) => setSale(s.saleId, { listPriceGross: x })}
            hint={was(s.listPriceGross)}
          />
          {s.listPriceNetManual ? (
            <MoneyField
              label={`Liste Fiyatı (Net) (${ccy})`}
              value={v.listPriceNet}
              onChange={(x) => setSale(s.saleId, { listPriceNet: x })}
              hint={<>Önceden elle girilmişti. {was(s.listPriceNet)}</>}
            />
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Liste Fiyatı (Net)</span>
              <span className="py-1.5 text-sm">
                {net != null ? <Money value={net} currency={ccy} /> : "—"}{" "}
                <span className="text-xs text-muted-foreground">(Brüt&apos;ten otomatik)</span>
              </span>
            </div>
          )}
          {s.isAgentChannel &&
            (negotiated ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Komisyon</span>
                <span className="py-1.5 text-sm">
                  {commission != null ? <Money value={commission} currency={ccy} /> : "—"}{" "}
                  <span className="text-xs text-muted-foreground">(pazarlıklı toplamdan)</span>
                </span>
              </div>
            ) : (
              <MoneyField
                label={`Komisyon (${ccy})`}
                value={v.commissionAmount}
                onChange={(x) => setSale(s.saleId, { commissionAmount: x })}
                hint={was(s.commissionAmount)}
              />
            ))}
          {s.extraWorksAmount !== 0 && (
            <MoneyField
              label={`Ek İşler Tutarı (${ccy})`}
              value={v.extraWorksAmount}
              onChange={(x) => setSale(s.saleId, { extraWorksAmount: x })}
              hint={was(s.extraWorksAmount)}
            />
          )}
          {s.deliveryDelayPenalty !== 0 && (
            <MoneyField
              label={`Gecikme Cezası (${ccy})`}
              value={v.deliveryDelayPenalty}
              onChange={(x) => setSale(s.saleId, { deliveryDelayPenalty: x })}
              hint={was(s.deliveryDelayPenalty)}
            />
          )}
        </div>
        {derived && (
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-md bg-muted px-3 py-2 text-xs sm:grid-cols-3">
            <span>
              Baz Fiyat: <Money value={derived.basePriceEur} currency={ccy} />
            </span>
            <span>
              Brüt İndirim: <Money value={derived.grossDiscount.tutar} currency={ccy} /> (
              {formatPercent(derived.grossDiscount.oran)})
            </span>
            <span>
              Net İndirim: <Money value={derived.netDiscount.tutar} currency={ccy} /> (
              {formatPercent(derived.netDiscount.oran)})
            </span>
          </div>
        )}
        {!isOrtak && (
          renderInstallmentPreview(s.saleId, "Taksit Planı (önizleme)", s.installments, v.salePrice)
        )}
      </div>
    );
  }

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        Para birimini değiştir
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Sözleşme Para Birimini Değiştir</DialogTitle>
            <DialogDescription>
              Mevcut para birimi: {currency}. Tutarlar kurla çevrilmez: yeni para biriminde her daire
              için Satış Fiyatı ve Liste Fiyatı (Brüt) girilir; taksitler önizlemede orana göre
              ölçeklenir, onaydan önce düzenlenebilir. Daire Kartı&apos;ndaki liste fiyatı değişmez.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Yükleniyor...
            </div>
          ) : contextError ? (
            <p className="text-sm text-danger-text">{contextError}</p>
          ) : ctx ? (
            <div className="grid gap-4">
              <div className="grid gap-1.5">
                <Label>Yeni Para Birimi</Label>
                <Select value={target} onValueChange={(v) => setTarget(v ?? "")}>
                  <SelectTrigger className="w-full" aria-label="Yeni Para Birimi">
                    <SelectValue placeholder="Para birimi seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {ctx.currencyOptions.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {target !== "" && (
                <>
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Yeni Fiyatlar ({ccy})</h3>
                    {ctx.sales.map((s) => renderSaleBlock(s))}
                    {negotiated && (
                      <MoneyField
                        label={`Toplam Komisyon (Pazarlıklı) (${ccy})`}
                        value={negotiatedTotal}
                        onChange={setNegotiatedTotal}
                        hint={
                          <>
                            Eski: <Money value={ctx.negotiatedCommissionTotal ?? 0} currency={currency} /> —
                            dairelere yeni Satış Fiyatı oranıyla dağıtılır.
                          </>
                        }
                      />
                    )}
                    {isOrtak &&
                      renderInstallmentPreview(
                        SHARED,
                        "Ortak Taksit Planı (önizleme)",
                        ctx.sharedInstallments,
                        allPricesEntered ? newSaleTotal : undefined
                      )}
                  </div>

                  {ctx.expenseItems.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold">Masraf Kalemleri ({ccy})</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {ctx.expenseItems.map((e) => (
                          <MoneyField
                            key={e.id}
                            label={e.label}
                            value={expenses[e.id]}
                            onChange={(x) => setExpenses((p) => ({ ...p, [e.id]: x }))}
                            hint={
                              <>
                                Eski: <Money value={e.amount} currency={currency} />
                              </>
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {needsRate && (
                    <ContractRateFields
                      currency={target}
                      contractDate={contractDate}
                      saleTotal={newSaleTotal}
                      mode={mode}
                      manualEurTotal={manualEurTotal}
                      onModeChange={setMode}
                      onManualEurTotalChange={setManualEurTotal}
                    />
                  )}
                  {target === "EUR" && (
                    <p className="text-sm text-muted-foreground">EUR sözleşmede kur yoktur.</p>
                  )}
                </>
              )}

              {deletionCount > 0 && (
                <div
                  role="alert"
                  className="rounded-lg border border-danger-border bg-danger-bg p-3 text-sm text-danger-text"
                >
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Sözleşme para birimini değiştirirseniz aşağıdaki {deletionCount} kayıt kalıcı olarak
                    silinir.
                  </div>
                  <ul className="mt-2 space-y-1 pl-6 text-xs">
                    {ctx.deletions.map((x, i) => (
                      <li key={i}>
                        {fmtDate(x.date)} · {x.kind} · {x.target} · {x.original}
                        {x.original !== x.contractAmount && <> (= {x.contractAmount})</>}
                        {x.agent && <> · Acente: {x.agent}</>}
                      </li>
                    ))}
                  </ul>
                  {commissionDeletions > 0 && (
                    <p className="mt-2 pl-6 font-medium">
                      {`Silinen ${commissionDeletions} komisyon ödemesi Acente Kartı'ndaki "Komisyon Ödemeleri" tablosundan ve Acente Fişi'nden de kalkar; acenteye yapılmış ödemeleri yeni para biriminde yeniden girmeniz gerekir.`}
                    </p>
                  )}
                  <label className="mt-3 flex items-center gap-2 pl-6 font-medium">
                    <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
                    Kayıtların silineceğini anladım
                  </label>
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                Daha önce üretilmiş Word sözleşmeleri eski para birimindedir; değişiklikten sonra
                yeniden üretin.
              </p>
              {target !== "" && validationError && (
                <p className="text-xs text-danger-text">{validationError}</p>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              variant={deletionCount > 0 ? "destructive" : "default"}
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
