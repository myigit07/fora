"use client";

import { Landmark, Pencil } from "lucide-react";
import { FxDiffMark, Money, MoneyWithEur } from "@/components/ui/money";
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
import { paymentRateNote } from "@/lib/format";
import {
  CommissionPaymentDialog,
  type EditableCommissionPayment,
} from "../../../satislar/[id]/commission-payment-dialog";
import { DeleteCommissionPaymentDialog } from "../../../satislar/[id]/delete-commission-payment-dialog";
import { TotalField } from "../../../satislar/[id]/total-field";
import { PaymentSection } from "./payment-section";

export type CommissionPaymentRow = EditableCommissionPayment & { exchangeRate: number | null };

// Komisyon — bir dairenin (satışın) komisyon ödemeleri. Tahsilatlar tablosuyla aynı
// çerçeve ve hizalama; tutar "gerçekte ödenen (€ …)" biçiminde (onaylı gösterim),
// Manuel Karşılık notu ve kur farkı korunur. Özet (Toplam / Ödenen / Kalan) altta.
export function CommissionPaymentsTable({
  title = "Komisyon",
  saleId,
  rows,
  currency,
  eurRate,
  canEdit,
  totals,
}: {
  title?: string;
  saleId: string;
  rows: CommissionPaymentRow[];
  currency: string;
  eurRate: number;
  canEdit: boolean;
  totals: { amount: number; paid: number; remaining: number };
}) {
  const sorted = [...rows].sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime());
  const showContractColumn = currency !== EUR && sorted.some((p) => p.originalCurrency !== currency);
  const colCount = 4 + (showContractColumn ? 1 : 0) + (canEdit ? 1 : 0);

  return (
    <PaymentSection
      title={title}
      icon={<Landmark className="h-4 w-4" />}
      action={canEdit ? <CommissionPaymentDialog saleId={saleId} /> : undefined}
      footer={
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 border-t pt-3 text-sm sm:grid-cols-3">
          <TotalField label="Toplam Komisyon" value={<Money value={totals.amount} currency={currency} />} />
          <TotalField label="Ödenen" value={<Money value={totals.paid} currency={currency} />} />
          <TotalField label="Kalan" value={<Money value={totals.remaining} currency={currency} />} />
        </dl>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tarih</TableHead>
            <TableHead className="text-right">Tutar</TableHead>
            {showContractColumn && <TableHead className="text-right">Sözleşme Karşılığı</TableHead>}
            <TableHead>Ödeme Yöntemi</TableHead>
            <TableHead>Not</TableHead>
            {canEdit && <TableHead className="w-20" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.length === 0 && (
            <TableRow>
              <TableCell colSpan={colCount}>
                <EmptyState
                  icon={Landmark}
                  title="Henüz komisyon ödemesi yok"
                  description="Bu daire için kaydedilmiş bir komisyon ödemesi bulunmuyor."
                />
              </TableCell>
            </TableRow>
          )}
          {sorted.map((p) => {
            const note = paymentRateNote(p, currency);
            return (
              <TableRow key={p.id}>
                <TableCell className="whitespace-nowrap">{p.paymentDate.toLocaleDateString("tr-TR")}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {/* Gerçekte ödenen tutar + birim; EUR dışıysa soluk "(€ …)". */}
                  <MoneyWithEur value={p.originalAmount} currency={p.originalCurrency} eur={p.amountEur} />
                  {/* Manuel karşılıkta not (Merkez Bankası kuru "(€ …)" ile zaten belli). */}
                  {note && p.exchangeRateType === "MANUEL" && (
                    <span className="block text-xs text-muted-foreground">{note}</span>
                  )}
                  <FxDiffMark value={fxDiff(p.amountEur, p.contractAmount, eurRate)} />
                </TableCell>
                {showContractColumn && (
                  <TableCell className="whitespace-nowrap text-right">
                    {p.originalCurrency !== currency && <Money value={p.contractAmount} currency={currency} />}
                  </TableCell>
                )}
                <TableCell>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</TableCell>
                <TableCell className="text-muted-foreground">{p.notes ?? "—"}</TableCell>
                {canEdit && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <CommissionPaymentDialog
                        saleId={saleId}
                        payment={p}
                        trigger={
                          <Button type="button" variant="ghost" size="icon-sm">
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Düzenle</span>
                          </Button>
                        }
                      />
                      <DeleteCommissionPaymentDialog saleId={saleId} paymentId={p.id} />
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
