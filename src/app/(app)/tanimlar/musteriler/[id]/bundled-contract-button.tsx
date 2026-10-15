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
import { ContractLanguagePicker } from "@/components/contract-language-picker";
import type { ContractLanguageAvailability } from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import {
  downloadDocxBase64,
  DOWNLOAD_REFRESH_DELAY_MS,
} from "@/lib/download-blob";

export type BundledSaleOption = {
  id: string;
  label: string;
  isActive: boolean;
  missingFields: string[];
  // Effective Acente identity for the top-level Emlakçı consistency check:
  // agentId is null for a direct sale / no Acente. agentName is the display label
  // (firma adı ya da sahibi) for the mismatch breakdown, null when no Acente.
  agentId: string | null;
  agentName: string | null;
};

type AgentChoice = "first" | "empty";

export function BundledContractButton({
  customerId,
  sales,
  languages,
  contractId,
  triggerLabel,
  canOpenCompany,
}: {
  customerId: string;
  sales: BundledSaleOption[];
  // Which languages have an ACTIVE TOPLU template (drives the language picker).
  languages: ContractLanguageAvailability;
  // When rendered on a Sözleşme Kartı (all sales share ONE contract), tag the
  // generated row with this contractId so it lands in that contract's history.
  contractId?: string;
  // Optional custom trigger label (default "Toplu Sözleşme Oluştur").
  triggerLabel?: string;
  /** company.view — şablon yoksa "Firma Kartı" bağlantısı; değilse düz metin. */
  canOpenCompany: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  // Sözleşme dili — no default; reset on every open so it's asked each time.
  const [language, setLanguage] = useState<ContractLanguage | null>(null);
  const hasTemplate = Object.values(languages).some(Boolean);
  const languageReady = language != null && languages[language];
  // Pre-check AKTIF sales only; İPTAL sales are shown but start unchecked.
  const [selected, setSelected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sales.map((s) => [s.id, s.isActive]))
  );

  // On agent mismatch the user picks how to fill the top-level Emlakçı block.
  // Default "empty" (block shown but blank — filled by hand in Word); the user can
  // switch to "first" (use the earliest sale-with-an-agent's Acente).
  const [agentChoice, setAgentChoice] = useState<AgentChoice>("empty");

  const selectedSales = useMemo(
    () => sales.filter((s) => selected[s.id]),
    [sales, selected]
  );
  const selectedIds = useMemo(
    () => selectedSales.map((s) => s.id),
    [selectedSales]
  );

  // Aggregated missing-field warnings for the CURRENTLY selected sales, prefixed
  // by daire (same non-blocking warning idea as the single-sale dialog).
  const missingWarnings = useMemo(
    () => selectedSales.flatMap((s) => s.missingFields.map((f) => `${s.label} — ${f}`)),
    [selectedSales]
  );

  // Top-level Emlakçı consistency: all selected daireler must share the same Acente
  // (identity by agentId; a direct sale / no Acente counts as one "none" bucket).
  // Mismatch ("some differ" or "some have one, some don't") is non-blocking — we
  // surface it and let the user choose. Mirrors resolveBundledAgent server-side.
  const agentConsistent = useMemo(() => {
    const ids = new Set(selectedSales.map((s) => s.agentId ?? "__none__"));
    return ids.size <= 1;
  }, [selectedSales]);

  const agentBreakdown = useMemo(
    () => selectedSales.map((s) => `${s.label}: ${s.agentName ?? "Acente yok"}`),
    [selectedSales]
  );

  function toggle(id: string, value: boolean) {
    setSelected((prev) => ({ ...prev, [id]: value }));
  }

  function openDialog() {
    setLanguage(null);
    setOpen(true);
  }

  async function handleGenerate() {
    if (!language) return;
    if (selectedIds.length === 0) {
      toast.error("En az bir daire seçin.");
      return;
    }
    setIsGenerating(true);
    // Choice only matters on mismatch; send undefined when consistent so the server
    // takes the normal path (same as today).
    const result = await generateBundledContract(
      customerId,
      selectedIds,
      agentConsistent ? undefined : agentChoice,
      contractId,
      language
    );
    setIsGenerating(false);

    if (result.error || !result.fileBase64) {
      toast.error(result.error ?? "Toplu sözleşme oluşturulamadı.");
      return;
    }
    downloadDocxBase64(result.fileBase64, result.fileName);
    toast.success("Toplu sözleşme oluşturuldu ve indirildi.");
    // Non-blocking per-daire floor-plan warnings (PDF plan / unreadable).
    result.warnings?.forEach((w) => toast.warning(w));
    setOpen(false);
    // Defer the RSC refresh so the (async) mobile download prompt can initiate
    // first — an immediate router.refresh() races with / cancels the download.
    setTimeout(() => router.refresh(), DOWNLOAD_REFRESH_DELAY_MS);
  }

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        <FileText className="h-4 w-4" />
        {triggerLabel ?? "Toplu Sözleşme Oluştur"}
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
            <div className="rounded-lg border border-warning-border bg-warning-bg p-3 text-sm text-warning-text">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                <div>
                  <p className="font-medium">
                    Aktif toplu sözleşme şablonu bulunamadı.
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    Oluşturmadan önce{" "}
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
                    üzerinden bir Toplu Sözleşme Şablonu (.docx) yükleyin.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ContractLanguagePicker
                name={`bundled-contract-language-${contractId ?? customerId}`}
                availability={languages}
                value={language}
                onChange={setLanguage}
              />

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

              {!agentConsistent && selectedIds.length > 0 && (
                <div className="rounded-lg border border-warning-border bg-warning-bg p-3 text-sm text-warning-text">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        Seçili dairelerin acente bilgileri farklı/eksik. Sözleşmedeki
                        tek Emlakçı bölümünü nasıl dolduralım?
                      </p>
                      <ul className="mt-2 max-h-32 list-inside list-disc overflow-y-auto text-muted-foreground">
                        {agentBreakdown.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                      <fieldset className="mt-3 space-y-2">
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="radio"
                            name="bundled-agent-choice"
                            className="mt-0.5 accent-primary"
                            checked={agentChoice === "first"}
                            onChange={() => setAgentChoice("first")}
                          />
                          <span>
                            İlk satışın acente bilgisini kullan
                            <span className="block text-xs text-muted-foreground">
                              (En erken sözleşme tarihli, acentesi olan daire)
                            </span>
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="radio"
                            name="bundled-agent-choice"
                            className="mt-0.5 accent-primary"
                            checked={agentChoice === "empty"}
                            onChange={() => setAgentChoice("empty")}
                          />
                          <span>
                            Boş bırak
                            <span className="block text-xs text-muted-foreground">
                              (Emlakçı bölümü sözleşmede görünür ama alanları boş;
                              Word&apos;de elle doldurulur)
                            </span>
                          </span>
                        </label>
                      </fieldset>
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
              disabled={!languageReady || isGenerating || selectedIds.length === 0}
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
