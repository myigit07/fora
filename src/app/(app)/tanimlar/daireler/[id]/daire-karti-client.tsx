"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { ArrowLeft, Home, FileText, History, MapPin, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Money } from "@/components/ui/money";
import { currencySymbol } from "@/lib/money";
import { APARTMENT_STATUS_LABELS } from "@/lib/labels";
import { deriveDisplayStatus } from "@/lib/apartment-status";
import { apartmentCardSchema, type ApartmentCardFormValues } from "../schema";
import {
  updateApartmentCard,
  uploadApartmentPlan,
  addApartmentNote,
} from "../actions";
import { NoteHistoryDialog, type ApartmentNoteEntry } from "./note-history-dialog";

type ApartmentCard = {
  id: string;
  unitNo: string;
  floor: number;
  type: string;
  orientation: string | null;
  areaM2: number;
  netAreaM2: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  listPriceEur: number | null;
  /** Liste fiyatının kendi para birimi (varsayılan EUR; asla otomatik çevrilmez). */
  listPriceCurrency: string;
  status: "MUSAIT" | "SATILDI" | "REZERVE";
  hasPlan: boolean;
};

type ProjectInfo = {
  id: string;
  name: string;
  ada: string | null;
  parsel: string | null;
  address: string | null;
};

// Read-only summary of the apartment's ACTIVE sale (single source of truth is
// the Satış Kartı). Null when there is no active sale — the whole section is then
// hidden, not just empty.
type SaleInfo = {
  id: string;
  contractId: string | null;
  customerName: string;
  agentName: string | null;
  contractDate: string;
  /** Satışın (sözleşmenin) para birimi — aşağıdaki tutarlar bu birimde. */
  currency: string;
  salePriceEur: number;
  commissionAmountEur: number;
  basePriceEur: number;
  installmentCount: number;
  collectedEur: number;
  remainingEur: number;
};

// "Satıldı" sistemce (aktif satıştan) türetilir, elle işaretlenemez — düzenleme
// dropdown'ı yalnız Müsait/Rezerve sunar (rezerve = "hâlâ müsait ama işaretli").
const EDIT_STATUS_OPTIONS: ApartmentCard["status"][] = ["MUSAIT", "REZERVE"];

// Aktif satış varsa daima SATILDI; yoksa saklanan REZERVE işaretini koru, stale
// SATILDI'yı Müsait'e indir — ortak deriveDisplayStatus (src/lib/apartment-status.ts).
function deriveEditableStatus(
  status: ApartmentCard["status"],
  hasActiveSale: boolean
): ApartmentCard["status"] {
  return deriveDisplayStatus({ status, hasActiveSale });
}

// Merges active catalog options with the record's current value so a later
// deactivation never hides (or drops) the value already stored on this Daire.
function withCurrent(options: string[], current: string | null | undefined): string[] {
  if (current && !options.includes(current)) return [current, ...options];
  return options;
}

function CatalogSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v ?? "")}
      disabled={disabled}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder}>
          {(val: string) => (val ? val : placeholder)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.length === 0 ? (
          <SelectItem value="__none__" disabled>
            Seçenek yok
          </SelectItem>
        ) : (
          options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
}

// Turns a plain-number-input change into a number or `undefined` (empty field).
function toOptionalNumber(raw: string): number | undefined {
  return raw === "" ? undefined : Number(raw);
}

export function DaireKartiClient({
  apartment,
  project,
  typeOptions,
  facadeOptions,
  planUrl,
  saleInfo,
  notes,
  canEdit,
  canNote,
}: {
  apartment: ApartmentCard;
  project: ProjectInfo;
  typeOptions: string[];
  facadeOptions: string[];
  planUrl: string | null;
  saleInfo: SaleInfo | null;
  notes: ApartmentNoteEntry[];
  /** definitions.write — alanlar, kaydet, daire planı. */
  canEdit: boolean;
  /** note.add — not ekleme (tüm roller). */
  canNote: boolean;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPlan, setIsUploadingPlan] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const planInputRef = useRef<HTMLInputElement>(null);

  const currentNote = notes[0] ?? null;
  const typeSelectOptions = withCurrent(typeOptions, apartment.type);
  const facadeSelectOptions = withCurrent(facadeOptions, apartment.orientation);

  const form = useForm<ApartmentCardFormValues>({
    resolver: zodResolver(apartmentCardSchema),
    defaultValues: {
      unitNo: apartment.unitNo,
      floor: apartment.floor,
      type: apartment.type,
      orientation: apartment.orientation ?? "",
      areaM2: apartment.areaM2,
      netAreaM2: apartment.netAreaM2 ?? undefined,
      bathroomCount: apartment.bathroomCount ?? undefined,
      balconyCount: apartment.balconyCount ?? undefined,
      listPriceEur: apartment.listPriceEur ?? undefined,
      status: deriveEditableStatus(apartment.status, !!saleInfo),
    },
  });

  async function onSubmit(values: ApartmentCardFormValues) {
    setIsSaving(true);
    const result = await updateApartmentCard(apartment.id, values);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Daire bilgileri güncellendi.");
    router.refresh();
  }

  async function handlePlanChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.set("apartmentId", apartment.id);
    formData.set("file", file);

    setIsUploadingPlan(true);
    const result = await uploadApartmentPlan(formData);
    setIsUploadingPlan(false);
    if (planInputRef.current) planInputRef.current.value = "";

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Daire planı yüklendi.");
    router.refresh();
  }

  async function handleAddNote() {
    const content = noteContent.trim();
    if (!content) {
      toast.error("Not içeriği boş olamaz.");
      return;
    }
    setIsAddingNote(true);
    const result = await addApartmentNote(apartment.id, { content });
    setIsAddingNote(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Not kaydedildi.");
    setNoteContent("");
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <Link
          href="/tanimlar/daireler"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Daireler
        </Link>
        <PageHeader
          icon={Home}
          title={`${project.name} — ${apartment.unitNo}`}
          description="Daire Kartı — daire bilgileri, planı ve not tarihçesi."
        />
      </FadeIn>

      {/* Proje bilgileri (salt okunur — kaynak: Proje Kartı) */}
      <div className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <MapPin className="h-4 w-4" />
            Proje Bilgileri
          </h2>
          <Link
            href={`/tanimlar/projeler/${project.id}`}
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            Proje Kartına Git
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Proje Adı</p>
            <p className="text-sm font-medium">{project.name}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Ada</p>
            <p className="text-sm font-medium">{project.ada || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Parsel</p>
            <p className="text-sm font-medium">{project.parsel || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Adres</p>
            <p className="text-sm font-medium">{project.address || "—"}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Ada, parsel ve adres bilgileri projeden gelir ve yalnızca Proje
          Kartından düzenlenebilir.
        </p>
      </div>

      {/* Satış bilgileri — yalnızca aktif satış varsa gösterilir (kaynak: Satış Kartı) */}
      {saleInfo && (
        <div className="card-surface p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Receipt className="h-4 w-4" />
              Satış Bilgileri
            </h2>
            {saleInfo.contractId && (
              <Link
                href={`/sozlesmeler/${saleInfo.contractId}`}
                className="text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                Sözleşme Kartına Git
              </Link>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Müşteri</dt>
              <dd className="font-medium">{saleInfo.customerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Acente</dt>
              <dd className="font-medium">{saleInfo.agentName ?? "Direkt Satış"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sözleşme Tarihi</dt>
              <dd className="font-medium">
                {new Date(saleInfo.contractDate).toLocaleDateString("tr-TR")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Satış Fiyatı</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                <Money value={saleInfo.salePriceEur} currency={saleInfo.currency} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Komisyon</dt>
              <dd className="font-medium"><Money value={saleInfo.commissionAmountEur} currency={saleInfo.currency} /></dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Baz Fiyat</dt>
              <dd className="font-medium"><Money value={saleInfo.basePriceEur} currency={saleInfo.currency} /></dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tahsil Edilen</dt>
              <dd className="font-medium"><Money value={saleInfo.collectedEur} currency={saleInfo.currency} /></dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Kalan</dt>
              <dd className="font-medium"><Money value={saleInfo.remainingEur} currency={saleInfo.currency} /></dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            Ödeme planı: {saleInfo.installmentCount} taksit. Bu bilgiler satıştan
            gelir ve yalnızca Satış Kartından düzenlenir.
          </p>
        </div>
      )}

      {/* Daire bilgileri formu */}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="card-surface p-4">
            <h2 className="mb-3 text-sm font-semibold text-foreground">
              Daire Bilgileri
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField
                control={form.control}
                name="unitNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Daire No</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="floor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kat</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step={1}
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? undefined : e.target.valueAsNumber
                          )
                        }
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durum</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      // Aktif satışa bağlı daire "Satıldı"da kilitli (serbest
                      // bırakma = sözleşme iptali).
                      disabled={!canEdit || !!saleInfo}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {(value: string) =>
                              APARTMENT_STATUS_LABELS[value] ?? value
                            }
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {EDIT_STATUS_OPTIONS.map((status) => (
                          <SelectItem key={status} value={status}>
                            {APARTMENT_STATUS_LABELS[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {saleInfo && (
                      <p className="text-xs text-muted-foreground">
                        Bu daire aktif bir satışa bağlı olduğu için durumu
                        &quot;Satıldı&quot;dır ve buradan değiştirilemez.
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tip</FormLabel>
                    <FormControl>
                      <CatalogSelect
                        value={field.value}
                        onChange={field.onChange}
                        options={typeSelectOptions}
                        placeholder="Tip seçin"
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="orientation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cephe</FormLabel>
                    <FormControl>
                      <CatalogSelect
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        options={facadeSelectOptions}
                        placeholder="Cephe seçin"
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="areaM2"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Brüt m²</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? undefined : e.target.valueAsNumber
                          )
                        }
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="netAreaM2"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Net m²</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(toOptionalNumber(e.target.value))}
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bathroomCount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Banyo Adedi</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(toOptionalNumber(e.target.value))}
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="balconyCount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Balkon Adedi</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(toOptionalNumber(e.target.value))}
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="listPriceEur"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Liste Fiyatı (Brüt) ({currencySymbol(apartment.listPriceCurrency)})</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(toOptionalNumber(e.target.value))}
                        disabled={!canEdit}
                      />
                    </FormControl>
                    {typeof field.value === "number" && !Number.isNaN(field.value) && (
                      <p className="text-xs text-muted-foreground">
                        <Money value={field.value} currency={apartment.listPriceCurrency} />
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {canEdit && (
            <div>
              <Button type="submit" disabled={isSaving} loading={isSaving}>
                {isSaving ? "Kaydediliyor..." : "Bilgileri Kaydet"}
              </Button>
            </div>
          )}
        </form>
      </Form>

      {/* Daire planı */}
      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Daire Planı
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          {apartment.hasPlan ? (
            planUrl ? (
              <a href={planUrl} target="_blank" rel="noopener noreferrer">
                <Button type="button" variant="outline">
                  <FileText className="h-4 w-4" />
                  Planı Görüntüle
                </Button>
              </a>
            ) : (
              <span className="text-sm text-muted-foreground">
                Belge görüntülenemedi (depolama yapılandırması).
              </span>
            )
          ) : (
            <span className="text-sm text-muted-foreground">
              Henüz daire planı eklenmemiş.
            </span>
          )}
        </div>
        {canEdit && (
          <div className="mt-3">
            <input
              ref={planInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              onChange={handlePlanChange}
              disabled={isUploadingPlan}
              className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {apartment.hasPlan
                ? "Yeni bir dosya seçerek planı değiştirebilirsiniz. "
                : ""}
              PDF, PNG veya JPG — maksimum 10 MB.
            </p>
          </div>
        )}
      </div>

      {/* Daire notları */}
      <div className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Daire Notları
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHistoryOpen(true)}
          >
            <History className="h-4 w-4" />
            Daire Not Tarihçesi
          </Button>
        </div>

        {currentNote ? (
          <div className="rounded-lg border bg-muted/20 p-3 text-sm">
            <p className="whitespace-pre-wrap break-words">{currentNote.content}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>
                {format(new Date(currentNote.createdAt), "dd MMMM yyyy HH:mm", {
                  locale: tr,
                })}
              </span>
              <span aria-hidden>•</span>
              <span>{currentNote.createdByName}</span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Henüz not eklenmemiş.</p>
        )}

        {canNote && (
          <div className="mt-3 space-y-2">
            <Textarea
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Yeni not ekleyin. Kaydettiğinizde mevcut not tarihçeye eklenir."
              rows={3}
              disabled={isAddingNote}
            />
            <Button
              type="button"
              onClick={handleAddNote}
              disabled={isAddingNote}
              loading={isAddingNote}
            >
              {isAddingNote ? "Kaydediliyor..." : "Notu Kaydet"}
            </Button>
          </div>
        )}
      </div>

      <NoteHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} notes={notes} />
    </div>
  );
}
