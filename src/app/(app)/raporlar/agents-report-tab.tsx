"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatEUR } from "@/lib/format";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { computePerAgentSummary, type SaleForReports } from "./aggregations";

export function AgentsReportTab({ sales }: { sales: SaleForReports[] }) {
  const [search, setSearch] = useState("");
  const perAgentSummary = useMemo(() => computePerAgentSummary(sales), [sales]);

  const filteredSummary = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("tr");
    if (!term) return perAgentSummary;
    return perAgentSummary.filter((a) =>
      a.agentName.toLocaleLowerCase("tr").includes(term)
    );
  }, [perAgentSummary, search]);

  const totals = useMemo(
    () =>
      filteredSummary.reduce(
        (acc, a) => ({
          totalPayable: acc.totalPayable + a.totalCommission,
          totalPaid: acc.totalPaid + a.paidCommission,
          totalRemaining: acc.totalRemaining + a.remainingCommission,
        }),
        { totalPayable: 0, totalPaid: 0, totalRemaining: 0 }
      ),
    [filteredSummary]
  );

  function handleExport() {
    downloadWorkbook(
      [
        {
          name: "Emlakçı Özeti",
          rows: filteredSummary.map((a) => ({
            Emlakçı: a.agentName,
            Firma: a.firmName || "",
            "Satış Adedi": a.salesCount,
            "Toplam Satış": a.totalSalesEur,
            "Daire Tipleri": a.apartmentTypes,
            "Toplam Komisyon": a.totalCommission,
            Ödenen: a.paidCommission,
            Kalan: a.remainingCommission,
          })),
        },
      ],
      "emlakci-komisyon-raporlari.xlsx"
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Emlakçı bazlı satış hacmi ve komisyon tahsilat durumu.
        </p>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Excel&apos;e Aktar
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card-surface p-5">
          <p className="text-xs text-muted-foreground">Toplam Ödenecek Komisyon</p>
          <p className="mt-1 text-2xl font-semibold text-primary">
            {formatEUR(totals.totalPayable)}
          </p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs text-muted-foreground">Ödenen Komisyon</p>
          <p className="mt-1 text-2xl font-semibold text-primary">
            {formatEUR(totals.totalPaid)}
          </p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs text-muted-foreground">Kalan Komisyon</p>
          <p className="mt-1 text-2xl font-semibold text-primary">
            {formatEUR(totals.totalRemaining)}
          </p>
        </div>
      </div>

      <div className="card-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-sm font-semibold text-primary">
            Emlakçı Bazlı Komisyon Özeti
          </h2>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Emlakçı adına göre ara..."
              className="pl-8"
            />
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Emlakçı</TableHead>
              <TableHead>Firma</TableHead>
              <TableHead>Satış Adedi</TableHead>
              <TableHead>Toplam Satış</TableHead>
              <TableHead>Daire Tipleri</TableHead>
              <TableHead>Toplam Komisyon</TableHead>
              <TableHead>Ödenen</TableHead>
              <TableHead>Kalan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSummary.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  {perAgentSummary.length === 0
                    ? "Veri yok."
                    : "Aramayla eşleşen emlakçı bulunamadı."}
                </TableCell>
              </TableRow>
            )}
            {filteredSummary.map((a) => (
              <TableRow key={a.agentId}>
                <TableCell>
                  <Link
                    href={`/raporlar/emlakcilar/${a.agentId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {a.agentName}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {a.firmName || "—"}
                </TableCell>
                <TableCell>{a.salesCount}</TableCell>
                <TableCell>{formatEUR(a.totalSalesEur)}</TableCell>
                <TableCell className="text-muted-foreground">
                  {a.apartmentTypes}
                </TableCell>
                <TableCell>{formatEUR(a.totalCommission)}</TableCell>
                <TableCell>{formatEUR(a.paidCommission)}</TableCell>
                <TableCell>{formatEUR(a.remainingCommission)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
