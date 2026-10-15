"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { FileText, AlertTriangle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { generateContract } from "./actions";
import { ContractLanguagePicker } from "@/components/contract-language-picker";
import type { ContractLanguageAvailability } from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import {
  downloadDocxBase64,
  DOWNLOAD_REFRESH_DELAY_MS,
} from "@/lib/download-blob";

export function GenerateContractButton({
  saleId,
  languages,
  missingFields,
  priorCount,
  latestGeneratedAt,
  canOpenCompany,
}: {
  saleId: string;
  // Which languages have an ACTIVE TEKLI template (drives the language picker).
  languages: ContractLanguageAvailability;
  missingFields: string[];
  priorCount: number;
  latestGeneratedAt: string | null;
  /** company.view — şablon yoksa "Firma Kartı" bağlantısı; değilse düz metin. */
  canOpenCompany: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  // Sözleşme dili — no default; reset on every open so it's asked each time.
  const [language, setLanguage] = useState<ContractLanguage | null>(null);
  const hasTemplate = Object.values(languages).some(Boolean);
  const canGenerate = language != null && languages[language];

  function openDialog() {
    setLanguage(null);
    setOpen(true);
  }

  async function handleGenerate() {
    if (!language) return;
    setIsGenerating(true);
    const result = await generateContract(saleId, language);
    setIsGenerating(false);

    if (result.error || !result.fileBase64) {
      toast.error(result.error ?? "Sözleşme oluşturulamadı.");
      return;
    }
    downloadDocxBase64(result.fileBase64, result.fileName);
    toast.success("Sözleşme oluşturuldu ve indirildi.");
    // Non-blocking floor-plan warnings (PDF plan / unreadable) — generation still
    // completed; just inform the user the image wasn't embedded.
    result.warnings?.forEach((w) => toast.warning(w));
    setOpen(false);
    // Defer the RSC refresh so the (async) mobile download prompt can initiate
    // first — an immediate router.refresh() races with / cancels the download.
    setTimeout(() => router.refresh(), DOWNLOAD_REFRESH_DELAY_MS);
  }

  const latestLabel = latestGeneratedAt
    ? new Date(latestGeneratedAt).toLocaleString("tr-TR")
    : null;

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        <FileText className="h-4 w-4" />
        Sözleşme Oluştur
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sözleşme Oluştur</DialogTitle>
            <DialogDescription>
              Firmanızın aktif Word şablonu bu satışın verileriyle doldurulur ve
              düzenlenebilir bir .docx dosyası olarak indirilir.
            </DialogDescription>
          </DialogHeader>

          {!hasTemplate ? (
            <div className="rounded-lg border border-warning-border bg-warning-bg p-3 text-sm text-warning-text">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                <div>
                  <p className="font-medium">Aktif sözleşme şablonu bulunamadı.</p>
                  <p className="mt-1 text-muted-foreground">
                    Sözleşme oluşturmadan önce{" "}
                    {canOpenCompany ? (
                      <Link
                        href="/tanimlar/firma-ayarlari"
                        className="font-medium text-primary hover:underline"
                      >
                        Firma Kartı
                      </Link>
                    ) : (
                      <span className="font-medium">Firma Kartı</span>
                    )}{" "}
                    üzerinden bir Word (.docx) sözleşme şablonu yükleyin.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ContractLanguagePicker
                name={`contract-language-${saleId}`}
                availability={languages}
                value={language}
                onChange={setLanguage}
              />

              {priorCount > 0 && (
                <div className="rounded-lg border border-warning-border bg-warning-bg p-3 text-sm text-warning-text">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                    <p>
                      Bu satış için daha önce{" "}
                      <span className="font-medium">{priorCount} sözleşme</span>{" "}
                      oluşturuldu
                      {latestLabel ? (
                        <>
                          {" "}
                          (son: <span className="font-medium">{latestLabel}</span>)
                        </>
                      ) : null}
                      . Yeniden oluşturabilirsiniz; yeni dosya geçmişe eklenir.
                    </p>
                  </div>
                </div>
              )}

              {missingFields.length > 0 && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  <div className="flex items-start gap-2">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="font-medium">
                        Aşağıdaki alanlar boş — yine de oluşturabilirsiniz (Word
                        dosyasında elle doldurabilirsiniz):
                      </p>
                      <ul className="mt-2 list-inside list-disc text-muted-foreground">
                        {missingFields.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {priorCount === 0 && missingFields.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Tüm sözleşme alanları dolu görünüyor. Oluşturmaya hazır.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              onClick={handleGenerate}
              disabled={!canGenerate || isGenerating}
              loading={isGenerating}
            >
              <FileText className="h-4 w-4" />
              {isGenerating ? "Oluşturuluyor..." : "Oluştur ve İndir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
