"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { Pencil, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { MoneyWithEur } from "@/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { toLocalDateParam } from "@/lib/date-range";
import { paymentRateNote } from "@/lib/format";
import {
  filterCommissionPayments,
  type CommissionPaymentFilters,
  type CommissionPaymentListRow,
} from "@/lib/commission-payment-list";
import { CommissionPaymentDialog } from "../../../satislar/[id]/commission-payment-dialog";
import { DeleteCommissionPaymentDialog } from "../../../satislar/[id]/delete-commission-payment-dialog";

const ALL = "__all__";

function keyToDate(key: string | undefined): Date | undefined {
  if (!key) return undefined;
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Acente Kartı "Komisyon Ödemeleri": acenteye yapılan her ödeme tek satır
// (gerçekte ödenen tutar + birim, EUR dışıysa "(€ …)"). İptal edilmiş
// sözleşmelerin ödemeleri de listelenir ("İptal edilmiş sözleşme" etiketi,
// düzenle/sil kapalı). Toplam satırı yok — üstteki "Satışlar ve Komisyonlar"
// toplamları ayrı kapsamdadır. Filtreler YALNIZ bu tabloyu etkiler; aynı filtre
// Acente Fişi PDF bağlantısına da geçer (üst bileşen).
export function CommissionPaymentsSection({
  rows,
  filters,
  onFiltersChange,
  canEdit,
  action,
}: {
  rows: CommissionPaymentListRow[];
  filters: CommissionPaymentFilters;
  onFiltersChange: (next: CommissionPaymentFilters) => void;
  canEdit: boolean;
  /** Başlığın sağ üstü — "Komisyon Ödemesi Ekle". */
  action?: ReactNode;
}) {
  const projects = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) map.set(r.projectId, r.projectName);
    return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  }, [rows]);

  // Daire seçenekleri seçili projeye göre daralır.
  const apartments = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) {
      if (filters.projectId && r.projectId !== filters.projectId) continue;
      map.set(r.apartmentId, r.unitNo);
    }
    return [...map]
      .map(([id, unitNo]) => ({ id, unitNo }))
      .sort((a, b) => a.unitNo.localeCompare(b.unitNo, "tr", { numeric: true }));
  }, [rows, filters.projectId]);

  const filtered = useMemo(() => filterCommissionPayments(rows, filters), [rows, filters]);
  const hasFilter = Object.values(filters).some(Boolean);

  function set(patch: Partial<CommissionPaymentFilters>) {
    onFiltersChange({ ...filters, ...patch });
  }

  return (
    <div className="card-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Wallet className="h-4 w-4" />
          Komisyon Ödemeleri
        </h2>
        {action}
      </div>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Tarih (Baş.)</span>
          <DatePicker
            value={keyToDate(filters.from)}
            onChange={(d) => set({ from: d ? toLocalDateParam(d) : undefined })}
            placeholder="Başlangıç"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Tarih (Bitiş)</span>
          <DatePicker
            value={keyToDate(filters.to)}
            onChange={(d) => set({ to: d ? toLocalDateParam(d) : undefined })}
            placeholder="Bitiş"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Proje</span>
          <Select
            value={filters.projectId ?? ALL}
            onValueChange={(v) =>
              // Proje değişince eski daire seçimi geçersiz olabilir → temizlenir.
              set({ projectId: !v || v === ALL ? undefined : v, apartmentId: undefined })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue>
                {(v: string) => (v === ALL ? "Tümü" : projects.find((p) => p.id === v)?.name ?? v)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tümü</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Daire</span>
          <Select
            value={filters.apartmentId ?? ALL}
            onValueChange={(v) => set({ apartmentId: !v || v === ALL ? undefined : v })}
          >
            <SelectTrigger className="w-full">
              <SelectValue>
                {(v: string) =>
                  v === ALL ? "Tümü" : apartments.find((a) => a.id === v)?.unitNo ?? v
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tümü</SelectItem>
              {apartments.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.unitNo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Müşteri</span>
          <Input
            value={filters.customer ?? ""}
            onChange={(e) => set({ customer: e.target.value || undefined })}
            placeholder="Ara..."
          />
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Filtreler yalnız bu tabloyu etkiler; Acente Fişi PDF&apos;i bu filtrelerle indirilir.
        </span>
        {hasFilter && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onFiltersChange({})}>
            <X className="h-3.5 w-3.5" />
            Filtreleri temizle
          </Button>
        )}
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Proje / Daire</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead className="text-right">Tutar</TableHead>
              <TableHead>Ödeme Yöntemi</TableHead>
              {canEdit && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={canEdit ? 6 : 5}>
                  <EmptyState
                    icon={Wallet}
                    title={hasFilter ? "Sonuç bulunamadı" : "Henüz komisyon ödemesi yok"}
                    description={
                      hasFilter
                        ? "Seçili filtrelere uyan bir komisyon ödemesi bulunmuyor."
                        : "Bu acenteye yapılmış bir komisyon ödemesi bulunmuyor."
                    }
                  />
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((p) => (
                <TableRow key={p.id} className={p.cancelled ? "text-muted-foreground" : undefined}>
                  <TableCell className="whitespace-nowrap">
                    {p.paymentDate.toLocaleDateString("tr-TR")}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={p.contractId ? `/sozlesmeler/${p.contractId}` : "/satislar"}
                      className="font-medium hover:underline"
                    >
                      {p.projectName} — {p.unitNo}
                    </Link>
                    {p.cancelled && (
                      <Badge variant="danger" className="ml-2">
                        İptal edilmiş sözleşme
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{p.customerName}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {/* Gerçekte ödenen tutar + birim; EUR dışıysa soluk "(€ …)". */}
                    <MoneyWithEur value={p.originalAmount} currency={p.originalCurrency} eur={p.amountEur} />
                    {p.exchangeRateType === "MANUEL" && (
                      <span className="block text-xs text-muted-foreground">
                        {paymentRateNote(p, p.contractCurrency)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</TableCell>
                  {canEdit && (
                    <TableCell>
                      {/* İptal edilmiş sözleşme: düzenle/sil kapalı (sunucu da reddeder). */}
                      {!p.cancelled && (
                        <div className="flex items-center gap-1">
                          <CommissionPaymentDialog
                            saleId={p.saleId}
                            payment={p}
                            trigger={
                              <Button type="button" variant="ghost" size="icon-sm">
                                <Pencil className="h-4 w-4" />
                                <span className="sr-only">Düzenle</span>
                              </Button>
                            }
                          />
                          <DeleteCommissionPaymentDialog saleId={p.saleId} paymentId={p.id} />
                        </div>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
