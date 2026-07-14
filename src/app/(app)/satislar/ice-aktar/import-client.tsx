"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatEUR } from "@/lib/format";
import {
  MAX_IMPORT_FILE_BYTES,
  SATISLAR_SHEET,
  TAKSITLER_SHEET,
} from "@/lib/excel/sale-import-columns";
import {
  validateImportRows,
  type ReferenceAgent,
  type ReferenceProject,
  type ValidatedSaleRow,
} from "./import-parser";
import { importSales } from "./actions";

type ImportResult = {
  createdCount: number;
  skipped: { rowIndex: number; errors: string[] }[];
};

export function ImportClient({
  projects,
  agents,
}: {
  projects: ReferenceProject[];
  agents: ReferenceAgent[];
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ValidatedSaleRow[] | null>(null);
  const [validCount, setValidCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setResult(null);
    setParseError(null);

    if (selected.size > MAX_IMPORT_FILE_BYTES) {
      setFile(null);
      setRows(null);
      setParseError("Dosya 5 MB'den küçük olmalıdır.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setFile(selected);

    try {
      const buffer = await selected.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });

      const salesSheet = wb.Sheets[SATISLAR_SHEET];
      const installmentsSheet = wb.Sheets[TAKSITLER_SHEET];
      if (!salesSheet) {
        setParseError(`"${SATISLAR_SHEET}" sayfası bulunamadı.`);
        setRows(null);
        return;
      }

      const saleRawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(salesSheet, {
        defval: null,
      });
      const installmentRawRows = installmentsSheet
        ? XLSX.utils.sheet_to_json<Record<string, unknown>>(installmentsSheet, {
            defval: null,
          })
        : [];

      const parsed = validateImportRows(saleRawRows, installmentRawRows, {
        projects,
        agents,
      });
      setRows(parsed.rows);
      setValidCount(parsed.validCount);
      setErrorCount(parsed.errorCount);
    } catch {
      setParseError("Dosya okunamadı. Lütfen geçerli bir .xlsx dosyası seçin.");
      setRows(null);
    }
  }

  function handleImport() {
    if (!file) return;
    const formData = new FormData();
    formData.set("file", file);

    startTransition(async () => {
      const res = await importSales(formData);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setResult({ createdCount: res.createdCount, skipped: res.skipped });
      if (res.createdCount > 0) {
        toast.success(`${res.createdCount} satış içe aktarıldı.`);
      } else {
        toast.error("Hiçbir satış içe aktarılamadı.");
      }
      setFile(null);
      setRows(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    });
  }

  return (
    <div className="space-y-4">
      <div className="card-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-sm font-semibold text-primary">Adım 1: Şablonu İndirin</h2>
            <p className="text-sm text-muted-foreground">
              Doğru sütun başlıklarını içeren Excel şablonunu indirip doldurun.
            </p>
          </div>
          <a href="/api/satislar/sablon">
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Şablon İndir
            </Button>
          </a>
        </div>
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-1 font-heading text-sm font-semibold text-primary">Adım 2: Dosyayı Yükleyin</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Doldurduğunuz .xlsx dosyasını seçin. Kaydetmeden önce satırları önizleyebilirsiniz.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          onChange={handleFileChange}
          className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
        />
        {parseError && (
          <Alert variant="destructive" className="mt-3">
            <AlertTitle>Hata</AlertTitle>
            <AlertDescription>{parseError}</AlertDescription>
          </Alert>
        )}
      </div>

      {rows && rows.length > 0 && (
        <div className="card-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-sm font-semibold text-primary">Adım 3: Önizleme</h2>
            <div className="flex items-center gap-2">
              <Badge variant="default">{validCount} geçerli</Badge>
              {errorCount > 0 && <Badge variant="destructive">{errorCount} hatalı</Badge>}
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sıra No</TableHead>
                  <TableHead>Proje</TableHead>
                  <TableHead>Daire</TableHead>
                  <TableHead>Müşteri</TableHead>
                  <TableHead>Sözleşme Tarihi</TableHead>
                  <TableHead>Satış Fiyatı</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.rowIndex} className={row.errors.length > 0 ? "bg-destructive/5" : ""}>
                    <TableCell>{row.rowIndex}</TableCell>
                    <TableCell>{row.projectName ?? "—"}</TableCell>
                    <TableCell>{row.unitNo ?? "—"}</TableCell>
                    <TableCell>{row.customerName ?? "—"}</TableCell>
                    <TableCell>
                      {row.contractDate ? row.contractDate.toLocaleDateString("tr-TR") : "—"}
                    </TableCell>
                    <TableCell>
                      {row.salePriceEur !== undefined ? formatEUR(row.salePriceEur) : "—"}
                    </TableCell>
                    <TableCell>
                      {row.errors.length === 0 ? (
                        <Badge variant="default">Geçerli</Badge>
                      ) : (
                        <div className="space-y-0.5">
                          {row.errors.map((err, i) => (
                            <div key={i} className="text-xs text-destructive">
                              {err}
                            </div>
                          ))}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="mt-4 flex justify-end">
            <Button onClick={handleImport} disabled={validCount === 0 || isPending}>
              <Upload className="h-4 w-4" />
              {isPending ? "İçe Aktarılıyor..." : `${validCount} Satışı İçe Aktar`}
            </Button>
          </div>
        </div>
      )}

      {rows && rows.length === 0 && !parseError && (
        <Alert>
          <AlertTitle>Veri bulunamadı</AlertTitle>
          <AlertDescription>
            &quot;{SATISLAR_SHEET}&quot; sayfasında içe aktarılacak satır bulunamadı.
          </AlertDescription>
        </Alert>
      )}

      {result && (
        <div className="card-surface p-4">
          <h2 className="mb-2 font-heading text-sm font-semibold text-primary">Sonuç</h2>
          <p className="text-sm">
            <span className="font-medium text-primary">{result.createdCount}</span> satış başarıyla
            içe aktarıldı.
          </p>
          {result.skipped.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-sm font-medium text-destructive">
                {result.skipped.length} satır atlandı:
              </p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {result.skipped.map((s) => (
                  <li key={s.rowIndex}>
                    Sıra No {s.rowIndex}: {s.errors.join(" ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.createdCount > 0 && (
            <Link href="/satislar" className="mt-3 inline-block text-sm text-primary hover:underline">
              Satışlar listesine git →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
