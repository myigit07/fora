"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { FileText, AlertTriangle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { generateBundledContract } from "../actions";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function downloadDocx(fileBase64: string, fileName: string) {
  const binary = atob(fileBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: DOCX_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type BundledSaleOption = {
  id: string;
  label: string;
  isActive: boolean;
  missingFields: string[];
};

export function BundledContractButton({
  customerId,
  sales,
  hasTemplate,
}: {
  customerId: string;
  sales: BundledSaleOption[];
  hasTemplate: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  // Pre-check AKTIF sales only; İPTAL sales are shown but start unchecked.
  const [selected, setSelected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sales.map((s) => [s.id, s.isActive]))
  );

  const selectedIds = useMemo(
    () => sales.filter((s) => selected[s.id]).map((s) => s.id),
    [sales, selected]
  );

  // Aggregated missing-field warnings for the CURRENTLY selected sales, prefixed
  // by daire (same non-blocking warning idea as the single-sale dialog).
  const missingWarnings = useMemo(
    () =>
      sales
        .filter((s) => selected[s.id])
        .flatMap((s) => s.missingFields.map((f) => `${s.label} — ${f}`)),
    [sales, selected]
  );

  function toggle(id: string, value: boolean) {
    setSelected((prev) => ({ ...prev, [id]: value }));
  }

  async function handleGenerate() {
    if (selectedIds.length === 0) {
      toast.error("En az bir daire seçin.");
      return;
    }
    setIsGenerating(true);
    const result = await generateBundledContract(customerId, selectedIds);
    setIsGenerating(false);

    if (result.error || !result.fileBase64) {
      toast.error(result.error ?? "Toplu sözleşme oluşturulamadı.");
      return;
    }
    downloadDocx(result.fileBase64, result.fileName);
    toast.success("Toplu sözleşme oluşturuldu ve indirildi.");
    // Non-blocking per-daire floor-plan warnings (PDF plan / unreadable).
    result.warnings?.forEach((w) => toast.warning(w));
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FileText className="h-4 w-4" />
        Toplu Sözleşme Oluştur
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Toplu Sözleşme Oluştur</DialogTitle>
            <DialogDescription>
              Bu müşterinin seçtiğiniz daireleri tek bir Word (.docx) sözleşmesinde
              birleştirilir. Aktif satışlar işaretli gelir; iptal edilenleri de
              elle ekleyebilirsiniz.
            </DialogDescription>
          </DialogHeader>

          {!hasTemplate ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <div>
                  <p className="font-medium">
                    Aktif toplu sözleşme şablonu bulunamadı.
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Oluşturmadan önce{" "}
                    <Link
                      href="/tanimlar/firma-ayarlari"
                      className="font-medium text-primary hover:underline"
                    >
                      Firma Kartı
                    </Link>{" "}
                    üzerinden bir Toplu Sözleşme Şablonu (.docx) yükleyin.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ul className="space-y-1.5">
                {sales.map((s) => (
                  <li key={s.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-muted/20 p-2.5 text-sm">
                      <Checkbox
                        checked={!!selected[s.id]}
                        onCheckedChange={(value) => toggle(s.id, value === true)}
                      />
                      <span className="min-w-0 flex-1 truncate">{s.label}</span>
                      {!s.isActive && (
                        <Badge variant="secondary" className="shrink-0">
                          İptal
                        </Badge>
                      )}
                    </label>
                  </li>
                ))}
              </ul>

              {missingWarnings.length > 0 && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  <div className="flex items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="font-medium">
                        Aşağıdaki alanlar boş — yine de oluşturabilirsiniz (Word
                        dosyasında elle doldurabilirsiniz):
                      </p>
                      <ul className="mt-2 max-h-40 list-inside list-disc overflow-y-auto text-muted-foreground">
                        {missingWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              onClick={handleGenerate}
              disabled={!hasTemplate || isGenerating || selectedIds.length === 0}
              loading={isGenerating}
            >
              <FileText className="h-4 w-4" />
              {isGenerating
                ? "Oluşturuluyor..."
                : `Oluştur ve İndir (${selectedIds.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
