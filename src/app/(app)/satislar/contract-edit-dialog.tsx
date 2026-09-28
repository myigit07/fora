"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NumberInput } from "@/components/ui/number-input";
import { Combobox } from "@/components/combobox";
import {
  getContractEditData,
  setContractBuyers,
  removeApartmentFromContract,
  type ContractEditData,
} from "./contract-actions";
import { AddDaireForm } from "./add-daire-form";

type BuyerDraft = { customerId: string; name: string; ownershipPercent: number | undefined };

// FINANS-only "Sözleşmeyi Düzenle" surface (Sözleşme Kartı). v2: buyers are managed
// ONCE at the contract level (they apply to every daire) — add/remove/reorder/pay.
// Daire add/remove is also here. All writes go through the Part C server actions.
export function ContractEditDialog({
  contractId,
  saleId,
}: {
  contractId: string;
  saleId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ContractEditData | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingDaire, setAddingDaire] = useState(false);
  const [confirmRemoveSale, setConfirmRemoveSale] = useState<string | null>(null);
  // Local editable buyer draft (customerId + name + ownership%). Saved as a whole.
  const [buyerDraft, setBuyerDraft] = useState<BuyerDraft[]>([]);

  function seedDraft(d: ContractEditData) {
    setBuyerDraft(
      d.buyers.map((b) => ({
        customerId: b.customerId,
        name: b.name,
        ownershipPercent: b.ownershipPercent ?? undefined,
      }))
    );
  }

  async function refresh() {
    const result = await getContractEditData(contractId);
    if ("error" in result) {
      toast.error(result.error);
      setData(null);
      return;
    }
    setData(result);
    seedDraft(result);
  }

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setAddingDaire(false);
    setConfirmRemoveSale(null);
    getContractEditData(contractId)
      .then((result) => {
        if ("error" in result) {
          toast.error(result.error);
          setData(null);
        } else {
          setData(result);
          seedDraft(result);
        }
      })
      .finally(() => setLoading(false));
  }, [open, contractId]);

  async function run(
    fn: () => Promise<{ success?: true; error?: string } | { error: string }>,
    ok: string
  ) {
    setBusy(true);
    const result = await fn();
    setBusy(false);
    if (result && "error" in result && result.error) {
      toast.error(result.error);
      return false;
    }
    toast.success(ok);
    await refresh();
    router.refresh();
    return true;
  }

  const nameOf = (id: string) => data?.options.customers.find((c) => c.id === id)?.name ?? id;

  const multi = buyerDraft.length >= 2;
  const evenSplit = buyerDraft.length > 0 ? Math.round((100 / buyerDraft.length) * 100) / 100 : 0;
  const anyPct = buyerDraft.some((b) => b.ownershipPercent != null);
  const pctSum = buyerDraft.reduce((s, b) => s + (b.ownershipPercent ?? 0), 0);

  const buyerCandidates = (data?.options.customers ?? []).filter(
    (c) => !buyerDraft.some((b) => b.customerId === c.id)
  );

  function addBuyer(id: string) {
    if (!id || buyerDraft.some((b) => b.customerId === id)) return;
    setBuyerDraft((prev) => [...prev, { customerId: id, name: nameOf(id), ownershipPercent: undefined }]);
  }
  function removeBuyer(id: string) {
    setBuyerDraft((prev) => prev.filter((b) => b.customerId !== id));
  }
  function setPercent(id: string, pct: number | undefined) {
    setBuyerDraft((prev) => prev.map((b) => (b.customerId === id ? { ...b, ownershipPercent: pct } : b)));
  }

  async function saveBuyers() {
    if (buyerDraft.length === 0) {
      toast.error("En az bir alıcı gerekli.");
      return;
    }
    await run(
      () =>
        setContractBuyers(
          contractId,
          buyerDraft.map((b) => ({ customerId: b.customerId, ownershipPercent: b.ownershipPercent ?? null }))
        ),
      "Alıcılar güncellendi."
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline">Sözleşmeyi Düzenle</Button>} />
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Sözleşmeyi Düzenle{data ? ` — ${data.contract.contractNumber}` : ""}
          </DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Yükleniyor...
          </div>
        )}

        {!loading && data && (
          <div className="space-y-6">
            {/* --- Alıcılar (sözleşme geneli) --- */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Alıcılar & Mülkiyet Payları</h3>
              <p className="text-xs text-muted-foreground">
                Alıcılar sözleşme genelidir; sözleşmedeki tüm dairelere uygulanır. Paylar
                yalnızca bilgilendirme amaçlıdır.
              </p>
              <div className="flex flex-wrap gap-2">
                {buyerDraft.map((b) => (
                  <span
                    key={b.customerId}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 py-1 pl-3 pr-1 text-sm"
                  >
                    <span className="font-medium">{b.name}</span>
                    {multi && (
                      <span className="inline-flex items-center gap-0.5">
                        <span className="w-16">
                          <NumberInput
                            decimals={2}
                            value={b.ownershipPercent}
                            onChange={(v) =>
                              setPercent(b.customerId, v == null || Number.isNaN(v) ? undefined : v)
                            }
                            placeholder={String(evenSplit)}
                            className="h-6 px-1.5 text-right text-xs"
                          />
                        </span>
                        <span className="text-xs text-muted-foreground">%</span>
                      </span>
                    )}
                    {buyerDraft.length > 1 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeBuyer(b.customerId)}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-danger-text"
                        aria-label="Alıcıyı kaldır"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {multi && anyPct && (
                <p className="text-xs text-muted-foreground">
                  Pay toplamı: %{Math.round(pctSum * 100) / 100} (bilgilendirme amaçlı; %100 zorunlu değil)
                </p>
              )}

              <Combobox
                options={buyerCandidates.map((c) => ({
                  value: c.id,
                  label: c.phone ? `${c.name} — ${c.phone}` : c.name,
                }))}
                value=""
                onChange={(v) => v && addBuyer(v)}
                placeholder="Alıcı ekle"
                searchPlaceholder="Müşteri ara..."
              />
              <div className="flex justify-end">
                <Button type="button" size="sm" disabled={busy} onClick={saveBuyers}>
                  Alıcıları Kaydet
                </Button>
              </div>
            </section>

            {/* --- Daireler --- */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Daireler ({data.sales.length})</h3>
                {!addingDaire && (
                  <Button size="sm" variant="outline" onClick={() => setAddingDaire(true)}>
                    <Plus className="h-4 w-4" />
                    Daire Ekle
                  </Button>
                )}
              </div>

              <div className="divide-y rounded-lg border">
                {data.sales.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {s.projectName} · Daire {s.unitNo}
                        {s.id === saleId && (
                          <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-[11px]">
                            Bu daire
                          </Badge>
                        )}
                        {s.status === "IPTAL" && (
                          <span className="ml-1 text-xs text-muted-foreground">(İptal)</span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.installmentCount} taksit · {s.collectionCount} tahsilat
                      </p>
                    </div>
                    {data.sales.length > 1 &&
                      (confirmRemoveSale === s.id ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">Kendi sözleşmesine taşınsın mı?</span>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busy}
                            onClick={() =>
                              run(
                                () => removeApartmentFromContract(s.id),
                                "Daire kendi sözleşmesine taşındı."
                              ).then((okDone) => {
                                if (okDone) setConfirmRemoveSale(null);
                              })
                            }
                          >
                            Evet, Çıkar
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmRemoveSale(null)}>
                            Vazgeç
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setConfirmRemoveSale(s.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Çıkar
                        </Button>
                      ))}
                  </div>
                ))}
              </div>

              {data.contract.paymentEntryMode === "ORTAK" && data.sales.length > 1 && (
                <p className="text-xs text-muted-foreground">
                  Ortak ödemeli sözleşmelerde daire çıkarma, iptal akışıyla birlikte yapılır (bu sürümde
                  devre dışı).
                </p>
              )}

              {addingDaire && (
                <div className="rounded-lg border bg-muted/20 p-4">
                  <AddDaireForm
                    contractId={contractId}
                    contractCurrency={data.contract.currency}
                    salesChannel={data.contract.salesChannel}
                    mode={data.contract.paymentEntryMode}
                    projects={data.options.projects}
                    apartments={data.options.apartments}
                    apartmentFeatureOptions={data.options.apartmentFeatureOptions}
                    onCancel={() => setAddingDaire(false)}
                    onAdded={() => {
                      setAddingDaire(false);
                      void refresh();
                      router.refresh();
                    }}
                  />
                </div>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
