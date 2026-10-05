import { CalendarClock } from "lucide-react";
import { MoneyWithEur } from "@/components/ui/money";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toEur } from "@/lib/money";
import { INSTALLMENT_STATUS_LABELS, type InstallmentStatus } from "@/lib/installment-status";
import { PaymentSection } from "./payment-section";

/** Bir taksit satırı — kalan/durum FIFO dağılımından (computeInstallmentAllocations). */
export type InstallmentPlanRow = {
  id: string;
  installmentNo: number;
  dueDate: Date;
  amount: number;
  remaining: number;
  status: InstallmentStatus;
};

export function installmentBadgeVariant(status: InstallmentStatus) {
  return status === "ODENDI"
    ? "success"
    : status === "KISMI_ODENDI"
      ? "warning"
      : status === "GECIKMIS" || status === "KISMI_ODENDI_GECIKMIS"
        ? "danger"
        : "neutral";
}

// Taksit Planı — daire planı (Daire Bazlı) ve Ortak Taksit Planı için TEK tablo.
// Tutarlar sözleşme biriminde; EUR dışı sözleşmede altında soluk "(€ …)".
export function InstallmentPlanTable({
  title = "Taksit Planı",
  rows,
  currency,
  eurRate,
  emptyDescription,
}: {
  title?: string;
  rows: InstallmentPlanRow[];
  currency: string;
  eurRate: number;
  emptyDescription: string;
}) {
  return (
    <PaymentSection title={title} icon={<CalendarClock className="h-4 w-4" />}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">No</TableHead>
            <TableHead>Vade Tarihi</TableHead>
            <TableHead className="text-right">Tutar</TableHead>
            <TableHead className="text-right">Kalan</TableHead>
            <TableHead>Durum</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5}>
                <EmptyState icon={CalendarClock} title="Taksit planı yok" description={emptyDescription} />
              </TableCell>
            </TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="text-muted-foreground">{r.installmentNo}</TableCell>
              <TableCell>{r.dueDate.toLocaleDateString("tr-TR")}</TableCell>
              <TableCell className="text-right">
                <MoneyWithEur value={r.amount} currency={currency} eur={toEur(r.amount, eurRate)} />
              </TableCell>
              <TableCell className="text-right">
                {r.remaining <= 0 ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <MoneyWithEur value={r.remaining} currency={currency} eur={toEur(r.remaining, eurRate)} />
                )}
              </TableCell>
              <TableCell>
                <Badge variant={installmentBadgeVariant(r.status)}>{INSTALLMENT_STATUS_LABELS[r.status]}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </PaymentSection>
  );
}
