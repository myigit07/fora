"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CalendarClock, Pencil, Wallet } from "lucide-react";
import { FxDiffMark, Money, MoneyWithEur } from "@/components/ui/money";
import { EUR, fxDiff, toEur } from "@/lib/money";
import {
  computeInstallmentAllocations,
  INSTALLMENT_STATUS_LABELS,
  isOverdueStatus,
  type InstallmentStatus,
} from "@/lib/installment-status";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatOriginalAmount, formatPercent, paymentRateNote } from "@/lib/format";
import { derivePricing, toPricingSource } from "@/lib/contract/pricing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CollectionDialog } from "./collection-dialog";
import { DeleteCollectionDialog } from "./delete-collection-dialog";
import { TotalField } from "./total-field";
import type { SerializedCollection } from "./actions";

function Field({
  label,
  value,
  strong,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          "min-w-0 truncate text-right tabular-nums " +
          (strong ? "font-semibold" : "font-medium")
        }
      >
        {value}
      </dd>
    </div>
  );
}

type InstallmentRow = {
  id: string;
  installmentNo: number;
  dueDate: Date;
  amountEur: number;
};

// A money value with a small muted suffix — a ratio "(%12,5)" or a "manuel" tag.
function MoneyWithNote({ value, note, currency }: { value: number; note?: string; currency: string }) {
  return (
    <>
      <Money value={value} currency={currency} />
      {note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">({note})</span>}
    </>
  );
}

export function SaleFinancials({
  saleId,
  canEdit,
  saleActive,
  isAgentSale,
  showPriceSummary = true,
  showInstallmentsAndCollections = true,
  listPriceGrossEur,
  listPriceGrossManual,
  listPriceNetEur,
  listPriceNetManual,
  salePriceEur,
  commissionAmountEur,
  installments,
  initialCollections,
  currency = EUR,
  eurRate = 1,
}: {
  saleId: string;
  canEdit: boolean;
  saleActive: boolean;
  isAgentSale: boolean;
  // Tek-daireli Sözleşme Kartı'nda düz "Fiyat Özeti" bloğu gizlenir (sözleşme
  // seviyesinde D2 PriceSummaryD2 gösterildiği için). Default true. Taksit/tahsilat
  // bölümlerini etkilemez.
  showPriceSummary?: boolean;
  // ORTAK contracts keep taksit/tahsilat at the contract level → hide the per-sale
  // "Taksit Planı" + "Tahsilatlar" sections here. Fiyat Özeti stays. Default true.
  showInstallmentsAndCollections?: boolean;
  // Fiyat KAYNAK alanları; Baz Fiyat / Brüt-Net İndirim / komisyon oranı burada
  // pricing.ts ile türetilir (saklanmaz).
  listPriceGrossEur: number;
  listPriceGrossManual: boolean;
  listPriceNetEur: number;
  listPriceNetManual: boolean;
  salePriceEur: number;
  commissionAmountEur: number;
  installments: InstallmentRow[];
  initialCollections: SerializedCollection[];
  /** Sözleşme para birimi + kilitli kuru (tutarlar bu birimde; EUR parantezi için). */
  currency?: string;
  eurRate?: number;
}) {
  const isEurContract = currency === EUR;
  const [collections, setCollections] = useState(initialCollections);
  const pricingSource = toPricingSource({
    listPriceGrossEur,
    listPriceNetEur,
    salePriceEur,
    commissionAmountEur,
    salesChannel: isAgentSale ? "ACENTE_ILE" : null,
  });
  const derived = derivePricing(pricingSource);

  const sortedCollections = useMemo(
    () =>
      [...collections].sort(
        (a, b) => b.collectionDate.getTime() - a.collectionDate.getTime()
      ),
    [collections]
  );

  // Borçtan düşen tutar (sözleşme para birimi) — yüzde, kalan, FIFO, fazla ödeme.
  // Satırdaki "EUR Karşılığı" sütunu gerçek EUR'dur (amountEur).
  const totalCollected = useMemo(
    () => collections.reduce((sum, c) => sum + c.contractAmount, 0),
    [collections]
  );
  const collectedPercent =
    salePriceEur > 0
      ? Math.min(100, Math.round((totalCollected / salePriceEur) * 100))
      : 0;
  const remainingBalance = salePriceEur - totalCollected;

  const allocation = useMemo(
    () => computeInstallmentAllocations(installments, totalCollected),
    [installments, totalCollected]
  );
  // Vadesi geçmiş tutar artık KALAN bakiye üzerinden — kısmen ödenmiş gecikmiş
  // bir taksit yalnızca kalanı kadar sayılır (FIFO dağıtımı).
  const overdueAmount = installments.reduce((sum, i) => {
    const a = allocation.byId[i.id];
    return a && isOverdueStatus(a.status) ? sum + a.remaining : sum;
  }, 0);
  const overpayment = allocation.totalOverpayment;

  const badgeVariant = (status: InstallmentStatus) =>
    status === "ODENDI"
      ? "success"
      : status === "KISMI_ODENDI"
        ? "warning"
        : status === "GECIKMIS" || status === "KISMI_ODENDI_GECIKMIS"
          ? "danger"
          : "neutral";

  const canEditCollections = canEdit && saleActive;
  // "EUR Karşılığı" sütunu: EUR sözleşmede EUR ödenen satırda tutarın tekrarıdır.
  // EUR sözleşmede tüm satırlar EUR ise sütun hiç gösterilmez; karışıksa EUR
  // satırların hücresi boş kalır. EUR dışı sözleşmede sütun aynen kalır (kur
  // farkı işareti orada).
  const showEurColumn =
    !isEurContract || sortedCollections.some((c) => c.originalCurrency !== "EUR");
  const isRedundantEurCell = (originalCurrency: string) =>
    isEurContract && originalCurrency === "EUR";
  // "Sözleşme Karşılığı" sütunu (yalnız EUR dışı sözleşme): sözleşme biriminde
  // ödenen satırda tutarın tekrarıdır → hücre boş; tüm satırlar öyleyse sütun
  // gizli. Kur farkı işareti bu sütunda değil, "EUR Karşılığı"nda — etkilenmez.
  const showContractColumn =
    !isEurContract && sortedCollections.some((c) => c.originalCurrency !== currency);

  return (
    <>
      {showPriceSummary && (
      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Fiyat Özeti</h2>
        <dl className="grid grid-cols-1 gap-x-10 text-sm sm:grid-cols-2">
          <Field
            label="Liste Fiyatı (Brüt)"
            value={<MoneyWithNote currency={currency} value={listPriceGrossEur} note={listPriceGrossManual ? "manuel" : undefined} />}
          />
          <Field
            label="Liste Fiyatı (Net)"
            value={<MoneyWithNote currency={currency} value={listPriceNetEur} note={listPriceNetManual ? "manuel" : undefined} />}
          />
          <Field label="Satış Fiyatı" value={<Money value={salePriceEur} currency={currency} />} strong />
          {isAgentSale ? (
            <Field
              label="Komisyon Tutarı"
              value={
                <MoneyWithNote
                  currency={currency}
                  value={pricingSource.commissionAmountEur}
                  note={formatPercent(derived.commissionRate)}
                />
              }
            />
          ) : (
            <Field label="Komisyon Tutarı" value="Direkt Satış — yok" />
          )}
        </dl>
        <dl className="mt-3 grid grid-cols-1 gap-x-10 border-t pt-3 text-sm sm:grid-cols-2">
          <Field label="Baz Fiyat" value={<Money value={derived.basePriceEur} currency={currency} />} strong />
          <Field
            label="Brüt İndirim"
            value={
              <MoneyWithNote
                currency={currency}
                value={derived.grossDiscount.tutar}
                note={formatPercent(derived.grossDiscount.oran)}
              />
            }
          />
          <Field
            label="Net İndirim"
            value={
              <MoneyWithNote
                currency={currency}
                value={derived.netDiscount.tutar}
                note={formatPercent(derived.netDiscount.oran)}
              />
            }
          />
        </dl>
        {/* Tahsilat durumu ilerleme çubuğu — per-sale tahsilata dayanır; ORTAK'ta
            (showInstallmentsAndCollections=false) per-sale tahsilat boş olduğu için
            %0 yanıltıcı olur, o yüzden gizlenir. Fiyat kırılımı görünür kalır. */}
        {showInstallmentsAndCollections && (
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Tahsilat Durumu
              </span>
              <span
                className={
                  "text-2xl font-semibold tabular-nums " +
                  (collectedPercent >= 100
                    ? "text-success-text"
                    : collectedPercent >= 50
                      ? "text-foreground"
                      : "text-warning-text")
                }
              >
                %{collectedPercent}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${collectedPercent}%` }}
              />
            </div>
          </div>
        )}
      </section>
      )}

      {showInstallmentsAndCollections && (
      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Taksit Planı</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Taksit No</TableHead>
              <TableHead>Vade</TableHead>
              <TableHead>Tutar</TableHead>
              <TableHead>Kalan</TableHead>
              <TableHead>Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {installments.length === 0 && (
              <TableRow>
                <TableCell colSpan={5}>
                  <EmptyState
                    icon={CalendarClock}
                    title="Taksit planı yok"
                    description="Bu satış için taksit planı tanımlanmamış."
                  />
                </TableCell>
              </TableRow>
            )}
            {installments.map((inst) => {
              const a = allocation.byId[inst.id];
              const status = a?.status ?? "BEKLIYOR";
              const remaining = a?.remaining ?? inst.amountEur;
              return (
                <TableRow key={inst.id}>
                  <TableCell>{inst.installmentNo}</TableCell>
                  <TableCell>{inst.dueDate.toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell>
                    <MoneyWithEur value={inst.amountEur} currency={currency} eur={toEur(inst.amountEur, eurRate)} />
                  </TableCell>
                  <TableCell>
                    {remaining <= 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <MoneyWithEur value={remaining} currency={currency} eur={toEur(remaining, eurRate)} />
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={badgeVariant(status)}>
                      {INSTALLMENT_STATUS_LABELS[status]}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>
      )}

      {showInstallmentsAndCollections && (
      <section className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Tahsilatlar</h2>
          {canEditCollections && (
            <CollectionDialog
              saleId={saleId}
              onSaved={(created) =>
                setCollections((prev) => [...prev, created])
              }
            />
          )}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Orijinal Tutar + Kur</TableHead>
              {showContractColumn && <TableHead>Sözleşme Karşılığı</TableHead>}
              {showEurColumn && <TableHead>EUR Karşılığı</TableHead>}
              <TableHead>Ödeme Yöntemi</TableHead>
              <TableHead>Not</TableHead>
              {canEditCollections && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedCollections.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={(canEditCollections ? 5 : 4) + (showContractColumn ? 1 : 0) + (showEurColumn ? 1 : 0)}
                >
                  <EmptyState
                    icon={Wallet}
                    title="Henüz tahsilat yok"
                    description="Bu satış için kaydedilmiş bir tahsilat bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {sortedCollections.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.collectionDate.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell>
                  <span className="font-money">
                    {formatOriginalAmount(c.originalAmount, c.originalCurrency)}
                  </span>
                  {/* Manuel karşılık (≈ örtük kur) ya da kullanılan Merkez Bankası kuru. */}
                  {(() => {
                    const note = paymentRateNote(c, currency);
                    return note ? (
                      <span className="block text-xs text-muted-foreground">{note}</span>
                    ) : null;
                  })()}
                </TableCell>
                {showContractColumn && (
                  <TableCell>
                    {c.originalCurrency !== currency && (
                      <Money value={c.contractAmount} currency={currency} />
                    )}
                  </TableCell>
                )}
                {showEurColumn && (
                  <TableCell className="whitespace-nowrap">
                    {!isRedundantEurCell(c.originalCurrency) && (
                      <>
                        <Money value={c.amountEur} />
                        {/* Kur farkı = gerçek EUR − sözleşme kuruyla EUR (0 ise görünmez). */}
                        <FxDiffMark value={fxDiff(c.amountEur, c.contractAmount, eurRate)} />
                      </>
                    )}
                  </TableCell>
                )}
                <TableCell>{PAYMENT_METHOD_LABELS[c.paymentMethod]}</TableCell>
                <TableCell className="text-muted-foreground">
                  {c.notes ?? "—"}
                </TableCell>
                {canEditCollections && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <CollectionDialog
                        saleId={saleId}
                        collection={c}
                        onSaved={(updated) =>
                          setCollections((prev) =>
                            prev.map((item) =>
                              item.id === updated.id ? updated : item
                            )
                          )
                        }
                        trigger={
                          <Button type="button" variant="ghost" size="icon-sm">
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Düzenle</span>
                          </Button>
                        }
                      />
                      <DeleteCollectionDialog
                        saleId={saleId}
                        collectionId={c.id}
                        onDeleted={(deletedId) =>
                          setCollections((prev) =>
                            prev.filter((item) => item.id !== deletedId)
                          )
                        }
                      />
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 border-t pt-3 text-sm sm:grid-cols-3">
          <TotalField label="Toplam Tahsilat" value={<Money value={totalCollected} currency={currency} />} />
          <TotalField label="Kalan Borç" value={<Money value={Math.max(0, remainingBalance)} currency={currency} />} />
          <TotalField label="Vadesi Geçmiş Tutar" value={<Money value={overdueAmount} currency={currency} />} />
        </dl>
        {overpayment > 0 && (
          <div className="mt-3 flex items-baseline justify-between gap-4 rounded-lg border border-warning-border bg-warning-bg px-3 py-2 text-sm">
            <span className="text-warning-text">Fazla Ödeme</span>
            <span className="font-semibold tabular-nums text-warning-text">
              <Money value={overpayment} currency={currency} />
            </span>
          </div>
        )}
      </section>
      )}
    </>
  );
}
