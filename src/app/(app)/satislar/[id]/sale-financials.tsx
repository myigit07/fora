"use client";

import { useMemo, useState } from "react";
import { CalendarClock, Pencil, Wallet } from "lucide-react";
import { formatEUR } from "@/lib/format";
import {
  computeInstallmentStatuses,
  INSTALLMENT_STATUS_LABELS,
} from "@/lib/installment-status";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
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
import type { SerializedCollection } from "./actions";

function Field({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={strong ? "font-semibold" : ""}>{value}</dd>
    </div>
  );
}

type InstallmentRow = {
  id: string;
  installmentNo: number;
  dueDate: Date;
  amountEur: number;
};

export function SaleFinancials({
  saleId,
  canEdit,
  saleActive,
  agentId,
  listPriceEur,
  companyDiscountEur,
  agentCommissionDiscountEur,
  salePriceEur,
  basePriceEur,
  commissionRate,
  commissionAmountEur,
  installments,
  initialCollections,
}: {
  saleId: string;
  canEdit: boolean;
  saleActive: boolean;
  agentId: string | null;
  listPriceEur: number;
  companyDiscountEur: number;
  agentCommissionDiscountEur: number;
  salePriceEur: number;
  basePriceEur: number;
  commissionRate: number;
  commissionAmountEur: number;
  installments: InstallmentRow[];
  initialCollections: SerializedCollection[];
}) {
  const [collections, setCollections] = useState(initialCollections);

  const sortedCollections = useMemo(
    () =>
      [...collections].sort(
        (a, b) => b.collectionDate.getTime() - a.collectionDate.getTime()
      ),
    [collections]
  );

  const totalCollected = useMemo(
    () => collections.reduce((sum, c) => sum + c.amountEur, 0),
    [collections]
  );
  const collectedPercent =
    salePriceEur > 0
      ? Math.min(100, Math.round((totalCollected / salePriceEur) * 100))
      : 0;
  const remainingBalance = salePriceEur - totalCollected;

  const installmentStatuses = useMemo(
    () => computeInstallmentStatuses(installments, totalCollected),
    [installments, totalCollected]
  );
  const overdueAmount = installments
    .filter((i) => installmentStatuses[i.id] === "GECIKMIS")
    .reduce((sum, i) => sum + i.amountEur, 0);

  const canEditCollections = canEdit && saleActive;

  return (
    <>
      <section className="card-surface p-4">
        <h2 className="mb-3 font-heading text-sm font-semibold text-primary">Fiyat Özeti</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-5">
          <Field label="Liste Fiyatı" value={formatEUR(listPriceEur)} />
          <Field label="Firma İndirimi" value={formatEUR(companyDiscountEur)} />
          {agentId && (
            <Field
              label="Komisyon İndirimi"
              value={formatEUR(agentCommissionDiscountEur)}
            />
          )}
          <Field
            label="İndirim Tutarı"
            value={formatEUR(companyDiscountEur + agentCommissionDiscountEur)}
          />
          <Field label="Satış Fiyatı" value={formatEUR(salePriceEur)} strong />
        </dl>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-3 text-sm sm:grid-cols-5">
          {agentId ? (
            <>
              <Field
                label="Komisyon Oranı"
                value={`%${(commissionRate * 100).toLocaleString("tr-TR", {
                  maximumFractionDigits: 1,
                })}`}
              />
              <Field label="Komisyon Tutarı" value={formatEUR(commissionAmountEur)} />
            </>
          ) : (
            <Field label="Satış Tipi" value="Direkt Satış" />
          )}
          <Field label="Baz Fiyat" value={formatEUR(basePriceEur)} strong />
        </dl>
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Tahsilat Durumu
            </span>
            <span
              className={
                "text-2xl font-bold tabular-nums " +
                (collectedPercent >= 100
                  ? "text-emerald-600 dark:text-emerald-400"
                  : collectedPercent >= 50
                    ? "text-primary"
                    : "text-amber-600 dark:text-amber-400")
              }
            >
              %{collectedPercent}
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-primary to-emerald-500 transition-all duration-500"
              style={{ width: `${collectedPercent}%` }}
            />
          </div>
        </div>
      </section>

      <section className="card-surface p-4">
        <h2 className="mb-3 font-heading text-sm font-semibold text-primary">Taksit Planı</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Taksit No</TableHead>
              <TableHead>Vade</TableHead>
              <TableHead>Tutar</TableHead>
              <TableHead>Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {installments.length === 0 && (
              <TableRow>
                <TableCell colSpan={4}>
                  <EmptyState
                    icon={CalendarClock}
                    title="Taksit planı yok"
                    description="Bu satış için taksit planı tanımlanmamış."
                  />
                </TableCell>
              </TableRow>
            )}
            {installments.map((inst) => {
              const status = installmentStatuses[inst.id];
              return (
                <TableRow key={inst.id}>
                  <TableCell>{inst.installmentNo}</TableCell>
                  <TableCell>{inst.dueDate.toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell>{formatEUR(inst.amountEur)}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        status === "ODENDI"
                          ? "default"
                          : status === "GECIKMIS"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {INSTALLMENT_STATUS_LABELS[status]}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>

      <section className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-heading text-sm font-semibold text-primary">Tahsilatlar</h2>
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
              <TableHead>EUR Karşılığı</TableHead>
              <TableHead>Ödeme Yöntemi</TableHead>
              <TableHead>Not</TableHead>
              {canEditCollections && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedCollections.length === 0 && (
              <TableRow>
                <TableCell colSpan={canEditCollections ? 6 : 5}>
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
                  {c.originalAmount.toLocaleString("tr-TR")} {c.originalCurrency}
                  {c.originalCurrency !== "EUR" && (
                    <span className="text-muted-foreground">
                      {" "}
                      (kur: {(c.exchangeRate ?? 0).toLocaleString("tr-TR", {
                        maximumFractionDigits: 4,
                      })}
                      )
                    </span>
                  )}
                </TableCell>
                <TableCell>{formatEUR(c.amountEur)}</TableCell>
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
        <div className="mt-3 grid grid-cols-1 gap-3 border-t pt-3 text-sm sm:grid-cols-3">
          <Field label="Toplam Tahsilat" value={formatEUR(totalCollected)} />
          <Field label="Kalan Borç" value={formatEUR(remainingBalance)} />
          <Field label="Vadesi Geçmiş Tutar" value={formatEUR(overdueAmount)} />
        </div>
      </section>
    </>
  );
}
