"use client";

import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { MoneyWithEur } from "@/components/ui/money";

type FisiRow = {
  key: string;
  downloadHref: string;
  contractLabel: string;
  customerNames: string;
  unitNos: string;
  total: number;
  currency: string;
  totalEur: number;
  status: "AKTIF" | "IPTAL";
};

export function MusteriFisiClient({ rows }: { rows: FisiRow[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.customerNames.toLocaleLowerCase("tr").includes(q) ||
        r.contractLabel.toLocaleLowerCase("tr").includes(q) ||
        r.unitNos.toLocaleLowerCase("tr").includes(q)
    );
  }, [rows, query]);

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Sözleşme, müşteri veya daire ara..."
          className="pl-8"
        />
      </div>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sözleşme No</TableHead>
              <TableHead>Müşteri(ler)</TableHead>
              <TableHead>Daire(ler)</TableHead>
              <TableHead>Toplam Tutar</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead className="text-right">Müşteri Fişi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Kayıt bulunamadı.
                </TableCell>
              </TableRow>
            )}
            {filtered.map((r) => (
              <TableRow key={r.key}>
                <TableCell className="font-medium">{r.contractLabel}</TableCell>
                <TableCell>{r.customerNames}</TableCell>
                <TableCell>{r.unitNos}</TableCell>
                <TableCell>
                  <MoneyWithEur value={r.total} currency={r.currency} eur={r.totalEur} />
                </TableCell>
                <TableCell>
                  <Badge variant={r.status === "AKTIF" ? "success" : "danger"}>
                    {r.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <a href={r.downloadHref}>
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4" />
                      İndir
                    </Button>
                  </a>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
