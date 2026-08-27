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
import { Money } from "@/components/ui/money";

type SaleRow = {
  id: string;
  customerName: string;
  projectName: string;
  unitNo: string;
  salePriceEur: string;
  status: "AKTIF" | "IPTAL";
};

export function MusteriFisiClient({ sales }: { sales: SaleRow[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return sales;
    return sales.filter(
      (s) =>
        s.customerName.toLocaleLowerCase("tr").includes(q) ||
        s.projectName.toLocaleLowerCase("tr").includes(q) ||
        s.unitNo.toLocaleLowerCase("tr").includes(q)
    );
  }, [sales, query]);

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Müşteri, proje veya daire ara..."
          className="pl-8"
        />
      </div>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Müşteri</TableHead>
              <TableHead>Proje</TableHead>
              <TableHead>Daire No</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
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
            {filtered.map((sale) => (
              <TableRow key={sale.id}>
                <TableCell className="font-medium">{sale.customerName}</TableCell>
                <TableCell>{sale.projectName}</TableCell>
                <TableCell>{sale.unitNo}</TableCell>
                <TableCell><Money value={sale.salePriceEur} /></TableCell>
                <TableCell>
                  <Badge variant={sale.status === "AKTIF" ? "success" : "danger"}>
                    {sale.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <a href={`/api/satislar/${sale.id}/musteri-fisi`}>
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
