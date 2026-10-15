"use client";

import { useState } from "react";
import { addMonths } from "date-fns";
import { Layers, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/number-input";
import { DatePicker } from "@/components/ui/date-picker";
import { Money } from "@/components/ui/money";
import { EUR, currencySymbol } from "@/lib/money";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type InstallmentValue = { dueDate: Date; amountEur: number };

const MAX_INSTALLMENTS = 200;

function n(value: number | undefined | null) {
  return Number.isFinite(value) ? (value as number) : 0;
}

// Reusable installment schedule editor (add / bulk-generate / remove) — a
// controlled component bound via an RHF Controller. Used for both a daire's own
// schedule (DAIRE_BAZLI) and the shared contract schedule (ORTAK). When a
// `matchTarget` is given, a non-blocking mismatch warning is shown if the total
// doesn't equal it (mirrors the single-sale form's satış-fiyatı check).
export function InstallmentEditor({
  value,
  onChange,
  matchTarget,
  matchLabel = "satış fiyatına",
  emptyHint,
  currency = EUR,
}: {
  value: InstallmentValue[];
  onChange: (next: InstallmentValue[]) => void;
  matchTarget?: number;
  matchLabel?: string;
  emptyHint?: string;
  /** Sözleşme para birimi — taksit tutarları bu birimde. */
  currency?: string;
}) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkStart, setBulkStart] = useState<Date | undefined>(undefined);
  const [bulkCount, setBulkCount] = useState(12);
  const [bulkAmount, setBulkAmount] = useState(0);

  const rows = value ?? [];
  const total = rows.reduce((sum, inst) => sum + n(inst?.amountEur), 0);
  const bulkRemaining = MAX_INSTALLMENTS - rows.length;
  const bulkTotal = n(bulkCount) * n(bulkAmount);
  const bulkValid =
    !!bulkStart &&
    Number.isInteger(bulkCount) &&
    bulkCount >= 1 &&
    bulkCount <= bulkRemaining &&
    bulkAmount > 0;

  function addOne() {
    if (rows.length >= MAX_INSTALLMENTS) return;
    onChange([...rows, { dueDate: new Date(), amountEur: 0 }]);
  }

  function removeAt(index: number) {
    onChange(rows.filter((_, i) => i !== index));
  }

  function patchAt(index: number, patch: Partial<InstallmentValue>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function generateBulk() {
    if (!bulkStart || !bulkValid) return;
    const generated: InstallmentValue[] = Array.from({ length: bulkCount }, (_, i) => ({
      dueDate: addMonths(bulkStart, i),
      amountEur: bulkAmount,
    }));
    onChange([...rows, ...generated]);
    setBulkOpen(false);
    setBulkStart(undefined);
    setBulkAmount(0);
    setBulkCount(12);
  }

  const mismatch =
    matchTarget != null &&
    rows.length > 0 &&
    Math.round(total) !== Math.round(matchTarget);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Toplam {rows.length} taksit</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setBulkOpen((v) => !v)}>
            <Layers className="h-4 w-4" />
            Toplu Taksit Ekle
          </Button>
          <Button type="button" variant="outline" onClick={addOne}>
            <Plus className="h-4 w-4" />
            Taksit Ekle
          </Button>
        </div>
      </div>

      {bulkOpen && (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
          <p className="text-sm font-medium">Toplu Taksit Oluştur</p>
          <p className="text-xs text-muted-foreground">
            Başlangıç vadesinden itibaren aydan aya, eşit tutarlı taksitler
            oluşturulur. Sonrasında her satırı tek tek düzenleyebilirsiniz.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Başlangıç Vadesi</span>
              <DatePicker value={bulkStart} onChange={setBulkStart} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Taksit Sayısı</span>
              <NumberInput
                decimals={0}
                value={bulkCount}
                onChange={(v) => setBulkCount(Math.floor(n(v)))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Taksit Tutarı ({currencySymbol(currency)})</span>
              <NumberInput decimals={2} value={bulkAmount} onChange={(v) => setBulkAmount(n(v))} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span className="text-sm text-muted-foreground">
              Toplam (aylık, eşit):{" "}
              <span className="font-semibold text-foreground">
                <Money value={bulkTotal} currency={currency} />
              </span>
            </span>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setBulkOpen(false)}>
                Vazgeç
              </Button>
              <Button type="button" disabled={!bulkValid} onClick={generateBulk}>
                {bulkCount >= 1 && bulkCount <= bulkRemaining
                  ? `${bulkCount} Taksit Oluştur`
                  : "Taksit Oluştur"}
              </Button>
            </div>
          </div>
          {bulkCount > bulkRemaining && (
            <p className="text-xs text-danger-text">
              En fazla {MAX_INSTALLMENTS} taksit olabilir. Kalan hak:{" "}
              {Math.max(0, bulkRemaining)}.
            </p>
          )}
        </div>
      )}

      {rows.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Taksit No</TableHead>
              <TableHead>Vade Tarihi</TableHead>
              <TableHead>Tutar ({currencySymbol(currency)})</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={index}>
                <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                <TableCell>
                  <DatePicker
                    value={row.dueDate}
                    onChange={(d) => d && patchAt(index, { dueDate: d })}
                  />
                </TableCell>
                <TableCell>
                  <NumberInput
                    decimals={2}
                    value={row.amountEur}
                    onChange={(v) => patchAt(index, { amountEur: n(v) })}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => removeAt(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        emptyHint && <p className="text-sm text-muted-foreground">{emptyHint}</p>
      )}

      <div className="flex items-center justify-between border-t pt-3 text-sm">
        <span className="text-muted-foreground">Taksit Toplamı</span>
        <span className="font-semibold">
          <Money value={total} currency={currency} />
        </span>
      </div>

      {mismatch && (
        <Alert className="border-warning-border bg-warning-bg text-warning-text">
          <TriangleAlert className="h-4 w-4" />
          <AlertDescription className="text-warning-text/90">
            Taksit toplamı (<Money value={total} currency={currency} />) {matchLabel} (
            <Money value={matchTarget as number} currency={currency} />) eşit değil.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
