"use client";

import { Pencil, Wallet } from "lucide-react";
import { FxDiffMark, Money } from "@/components/ui/money";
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
import { EUR, fxDiff } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatOriginalAmount, paymentRateNote } from "@/lib/format";
import { CollectionDialog } from "../../../satislar/[id]/collection-dialog";
import { DeleteCollectionDialog } from "../../../satislar/[id]/delete-collection-dialog";
import { TotalField } from "../../../satislar/[id]/total-field";
import type { SerializedCollection } from "../../../satislar/[id]/actions";
import { PaymentSection } from "./payment-section";

/** Hedef: bir daire (Daire Bazlı) YA DA ORTAK sözleşme (sözleşme seviyesi tahsilat). */
export type CollectionTarget = { saleId: string } | { contractId: string };

export type CollectionTotals = {
  /** Borçtan düşen toplam (sözleşme birimi). */
  collected: number;
  remaining: number;
  overdue: number;
  overpayment: number;
};

// Tahsilatlar — daire tahsilatları ve Ortak Tahsilatlar için TEK tablo (kolonlar,
// hizalama, boş durum, alt özet ve düzenle/sil aynı). Satırlar sunucudan gelir;
// her kayıttan sonra diyaloglar router.refresh() çağırır, böylece başlıktaki
// Tahsilat/Kalan, Fiyat Özeti ve bu tablo birlikte güncellenir.
export function CollectionsTable({
  title = "Tahsilatlar",
  target,
  rows,
  currency,
  eurRate,
  canEdit,
  totals,
  emptyDescription,
}: {
  title?: string;
  target: CollectionTarget;
  rows: SerializedCollection[];
  currency: string;
  eurRate: number;
  canEdit: boolean;
  totals: CollectionTotals;
  emptyDescription: string;
}) {
  const isEurContract = currency === EUR;
  const sorted = [...rows].sort((a, b) => b.collectionDate.getTime() - a.collectionDate.getTime());
  // "EUR Karşılığı": EUR sözleşmede EUR ödenen satırda tutarın tekrarı → boş;
  // hepsi öyleyse sütun gizli. EUR dışı sözleşmede her zaman (kur farkı orada).
  const showEurColumn = !isEurContract || sorted.some((c) => c.originalCurrency !== EUR);
  // "Sözleşme Karşılığı": yalnız EUR dışı sözleşmede ve sözleşme biriminden farklı
  // ödenen en az bir satır varsa.
  const showContractColumn = !isEurContract && sorted.some((c) => c.originalCurrency !== currency);
  const colCount = 4 + (showContractColumn ? 1 : 0) + (showEurColumn ? 1 : 0) + (canEdit ? 1 : 0);
  const targetProps = "saleId" in target ? { saleId: target.saleId } : { contractId: target.contractId };

  return (
    <PaymentSection
      title={title}
      icon={<Wallet className="h-4 w-4" />}
      action={canEdit ? <CollectionDialog {...targetProps} /> : undefined}
      footer={
        <>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 border-t pt-3 text-sm sm:grid-cols-3">
            <TotalField label="Toplam Tahsilat" value={<Money value={totals.collected} currency={currency} />} />
            <TotalField label="Kalan Borç" value={<Money value={Math.max(0, totals.remaining)} currency={currency} />} />
            <TotalField label="Vadesi Geçmiş Tutar" value={<Money value={totals.overdue} currency={currency} />} />
          </dl>
          {totals.overpayment > 0 && (
            <div className="mt-3 flex items-baseline justify-between gap-4 rounded-lg border border-warning-border bg-warning-bg px-3 py-2 text-sm">
              <span className="text-warning-text">Fazla Ödeme</span>
              <span className="font-semibold tabular-nums text-warning-text">
                <Money value={totals.overpayment} currency={currency} />
              </span>
            </div>
          )}
        </>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tarih</TableHead>
            <TableHead className="text-right">Tutar</TableHead>
            {showContractColumn && <TableHead className="text-right">Sözleşme Karşılığı</TableHead>}
            {showEurColumn && <TableHead className="text-right">EUR Karşılığı</TableHead>}
            <TableHead>Ödeme Yöntemi</TableHead>
            <TableHead>Not</TableHead>
            {canEdit && <TableHead className="w-20" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.length === 0 && (
            <TableRow>
              <TableCell colSpan={colCount}>
                <EmptyState icon={Wallet} title="Henüz tahsilat yok" description={emptyDescription} />
              </TableCell>
            </TableRow>
          )}
          {sorted.map((c) => {
            const note = paymentRateNote(c, currency);
            return (
              <TableRow key={c.id}>
                <TableCell className="whitespace-nowrap">{c.collectionDate.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell className="text-right">
                  <span className="font-money">{formatOriginalAmount(c.originalAmount, c.originalCurrency)}</span>
                  {/* Manuel karşılık (≈ örtük kur) ya da kullanılan Merkez Bankası kuru. */}
                  {note && <span className="block text-xs text-muted-foreground">{note}</span>}
                </TableCell>
                {showContractColumn && (
                  <TableCell className="whitespace-nowrap text-right">
                    {c.originalCurrency !== currency && <Money value={c.contractAmount} currency={currency} />}
                  </TableCell>
                )}
                {showEurColumn && (
                  <TableCell className="whitespace-nowrap text-right">
                    {!(isEurContract && c.originalCurrency === EUR) && (
                      <>
                        <Money value={c.amountEur} />
                        {/* Kur farkı = gerçek EUR − sözleşme kuruyla EUR (0 ise görünmez). */}
                        <FxDiffMark value={fxDiff(c.amountEur, c.contractAmount, eurRate)} />
                      </>
                    )}
                  </TableCell>
                )}
                <TableCell>{PAYMENT_METHOD_LABELS[c.paymentMethod as keyof typeof PAYMENT_METHOD_LABELS] ?? c.paymentMethod}</TableCell>
                <TableCell className="text-muted-foreground">{c.notes ?? "—"}</TableCell>
                {canEdit && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <CollectionDialog
                        {...targetProps}
                        collection={c}
                        trigger={
                          <Button type="button" variant="ghost" size="icon-sm">
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Düzenle</span>
                          </Button>
                        }
                      />
                      <DeleteCollectionDialog {...targetProps} collectionId={c.id} />
                    </div>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </PaymentSection>
  );
}
