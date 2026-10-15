"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import Link from "next/link";
import { Plus, Layers, Pencil, Trash2, Download, Upload, FileText, Home, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { APARTMENT_STATUS_LABELS } from "@/lib/labels";
import { Money } from "@/components/ui/money";
import { currencySymbol } from "@/lib/money";
import { calcListPriceNet } from "@/lib/contract/pricing";
import {
  endListRestore,
  readListFilters,
  writeListFilters,
} from "@/lib/list-filter-storage";
import {
  apartmentSchema,
  bulkApartmentSchema,
  type ApartmentFormValues,
  type BulkApartmentFormValues,
} from "./schema";
import {
  createApartment,
  updateApartment,
  deleteApartment,
  bulkCreateApartments,
} from "./actions";
import { deriveDisplayStatus, type ApartmentStatus } from "@/lib/apartment-status";

type ApartmentRow = {
  id: string;
  unitNo: string;
  floor: number;
  type: string;
  orientation: string | null;
  areaM2: string;
  // Liste Fiyatı (Brüt) = Daire Kartı fiyatı (Apartment.listPrice), kendi para
  // biriminde; boşsa null. Liste Fiyatı (Net) calcListPriceNet ile türetilir.
  listPrice: number | null;
  listPriceCurrency: string;
  // Ham saklanan durum — yalnız MUSAIT/REZERVE ayrımı (düzenleme + rezerve
  // işareti) için anlamlı. "Satıldı" ekranda buradan OKUNMAZ.
  status: ApartmentStatus;
  // Gerçek aktif (AKTIF) satış var mı — gösterilen "Satıldı" durumunun TEK
  // kaynağı (stale status alanına güvenilmez).
  hasActiveSale: boolean;
  projectId: string;
  projectName: string;
};

type ProjectOption = { id: string; name: string };

// Gösterilen durum (liste, durum filtresi, Excel): deriveDisplayStatus
// (src/lib/apartment-status.ts) — Daireler PDF'i ve Daire Kartı ile aynı kaynak.

// Filtre tüm durumları listeler (Müsait/Satıldı/Rezerve — gösterilen duruma göre).
const STATUS_OPTIONS: ApartmentStatus[] = ["MUSAIT", "SATILDI", "REZERVE"];

// Düzenleme/ekleme dropdown'ı yalnız elle set edilebilen durumları sunar:
// "Satıldı" sistemce (satıştan) türetilir, elle işaretlenemez.
const EDIT_STATUS_OPTIONS: ApartmentStatus[] = ["MUSAIT", "REZERVE"];

const ALL_PROJECTS = "__all__";
const ALL_STATUS = "__all__";

function statusBadgeVariant(status: ApartmentStatus) {
  if (status === "MUSAIT") return "success";
  if (status === "SATILDI") return "neutral";
  return "warning"; // REZERVE
}

// Merges the active catalog options with the row's current value so editing a
// record whose type/cephe was later deactivated still shows (and keeps) it.
function withCurrent(options: string[], current: string | null | undefined): string[] {
  if (current && !options.includes(current)) return [current, ...options];
  return options;
}

// Dropdown bound to a plain string value (used for both Tip and Cephe). The
// catalog values are their own display labels, so no label map is needed.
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

// Daire planı upload cap — mirrors the server-side storage validation
// (MAX_FILE_SIZE_BYTES). Checked client-side too so an oversize pick shows a
// friendly toast instead of tripping Next's Server Action body limit (an uncaught
// 500). Keep in sync with next.config.mjs serverActions.bodySizeLimit (> this).
const MAX_PLAN_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function ApartmentFormDialog({
  open,
  onOpenChange,
  editing,
  projectId,
  projects,
  typeOptions,
  facadeOptions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: ApartmentRow | null;
  projectId: string;
  projects: ProjectOption[];
  typeOptions: string[];
  facadeOptions: string[];
  onSaved: () => void;
}) {
  const isAllProjects = projectId === ALL_PROJECTS;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState(
    isAllProjects ? "" : projectId
  );
  // Daire planı is REQUIRED when creating (not when editing) — a new record must
  // ship with a plan going forward. The file lives outside RHF (files are awkward
  // as form values) and is sent as multipart to createApartment.
  const [planFile, setPlanFile] = useState<File | null>(null);
  const planInputRef = useRef<HTMLInputElement>(null);

  const typeSelectOptions = withCurrent(typeOptions, editing?.type);
  const facadeSelectOptions = withCurrent(facadeOptions, editing?.orientation);

  const form = useForm<ApartmentFormValues>({
    resolver: zodResolver(apartmentSchema),
    values: editing
      ? {
          unitNo: editing.unitNo,
          floor: editing.floor,
          type: editing.type,
          orientation: editing.orientation ?? "",
          areaM2: Number(editing.areaM2),
          listPriceEur: editing.listPrice ?? undefined,
          // Aktif satışı olan daire "Satıldı" (alan devre dışı); aksi hâlde stale
          // SATILDI'yı Müsait'e indir, REZERVE'i koru.
          status: deriveDisplayStatus(editing),
        }
      : {
          unitNo: "",
          floor: 1,
          type: "",
          orientation: "",
          areaM2: 0,
          listPriceEur: undefined,
          status: "MUSAIT",
        },
  });

  useEffect(() => {
    if (open && !editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTargetProjectId(isAllProjects ? "" : projectId);
      setPlanFile(null);
      if (planInputRef.current) planInputRef.current.value = "";
    }
  }, [open, editing, isAllProjects, projectId]);

  async function onSubmit(values: ApartmentFormValues) {
    // Editing = quick inline update (core fields only), stay on the list.
    if (editing) {
      setIsSubmitting(true);
      const result = await updateApartment(editing.id, values);
      setIsSubmitting(false);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Daire güncellendi.");
      onOpenChange(false);
      onSaved();
      return;
    }

    if (!targetProjectId) {
      toast.error("Lütfen bir proje seçin.");
      return;
    }
    if (!planFile) {
      toast.error("Daire planı gereklidir.");
      return;
    }
    if (planFile.size > MAX_PLAN_SIZE_BYTES) {
      toast.error("Daire planı en fazla 10 MB olabilir.");
      return;
    }

    const formData = new FormData();
    formData.set("unitNo", values.unitNo);
    formData.set("floor", String(values.floor));
    formData.set("type", values.type);
    formData.set("orientation", values.orientation ?? "");
    formData.set("areaM2", String(values.areaM2));
    formData.set("listPriceEur", values.listPriceEur === undefined ? "" : String(values.listPriceEur));
    formData.set("status", values.status);
    formData.set("plan", planFile);

    setIsSubmitting(true);
    const result = await createApartment(targetProjectId, formData);
    setIsSubmitting(false);
    if (result.error || !result.id) {
      toast.error(result.error ?? "Daire eklenemedi.");
      return;
    }
    toast.success("Daire eklendi.");
    onOpenChange(false);
    // Stay on the Daireler list and refresh so the new apartment appears; the
    // user opens its card manually from the list when they want to.
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Daireyi Düzenle" : "Yeni Daire Ekle"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {!editing && isAllProjects && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Proje</label>
                <Select
                  value={targetProjectId}
                  onValueChange={(v) => setTargetProjectId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(value: string) =>
                        projects.find((p) => p.id === value)?.name ??
                        "Proje seçin"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="unitNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Daire No</FormLabel>
                    <FormControl>
                      <Input {...field} />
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
                      <NumberInput
                        decimals={0}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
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
                      <NumberInput
                        decimals={1}
                        value={field.value}
                        onChange={field.onChange}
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
                    {/* Daire Kartı alanıyla aynı: isteğe bağlı, boş = fiyat yok
                        (NumberInput boşu 0 yapar; burada boş ≠ 0). */}
                    <FormLabel>
                      Liste Fiyatı (Brüt) ({currencySymbol(editing?.listPriceCurrency ?? "EUR")})
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(e.target.value === "" ? undefined : Number(e.target.value))
                        }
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
                      // "Satıldı" satıştan türetilir; satılmış dairenin durumu
                      // buradan değiştirilemez (iptal = sözleşme iptali).
                      disabled={editing?.hasActiveSale ?? false}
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
                    {editing?.hasActiveSale && (
                      <p className="text-xs text-muted-foreground">
                        Bu daire aktif bir satışa bağlı olduğu için durumu
                        &quot;Satıldı&quot;dır ve buradan değiştirilemez.
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {!editing && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Daire Planı</label>
                <input
                  ref={planInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={(e) => setPlanFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
                />
                <p className="text-xs text-muted-foreground">
                  Zorunlu — PDF, PNG veya JPG, maksimum 10 MB. Diğer detayları kart
                  sayfasında ekleyebilirsiniz.
                </p>
              </div>
            )}
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                {isSubmitting
                  ? "Kaydediliyor..."
                  : editing
                    ? "Kaydet"
                    : "Oluştur"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function BulkApartmentDialog({
  open,
  onOpenChange,
  projectId,
  projects,
  typeOptions,
  facadeOptions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projects: ProjectOption[];
  typeOptions: string[];
  facadeOptions: string[];
  onSaved: () => void;
}) {
  const isAllProjects = projectId === ALL_PROJECTS;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState(
    isAllProjects ? "" : projectId
  );
  const form = useForm<BulkApartmentFormValues>({
    resolver: zodResolver(bulkApartmentSchema),
    defaultValues: {
      prefix: "",
      startNo: 1,
      endNo: 5,
      floor: 1,
      type: "",
      orientation: "",
      areaM2: 0,
    },
  });

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTargetProjectId(isAllProjects ? "" : projectId);
    }
  }, [open, isAllProjects, projectId]);

  async function onSubmit(values: BulkApartmentFormValues) {
    if (!targetProjectId) {
      toast.error("Lütfen bir proje seçin.");
      return;
    }
    setIsSubmitting(true);
    const result = await bulkCreateApartments(targetProjectId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`${result.count} daire eklendi.`);
    form.reset({
      prefix: "",
      startNo: 1,
      endNo: 5,
      floor: 1,
      type: "",
      orientation: "",
      areaM2: 0,
    });
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Toplu Daire Ekle</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {isAllProjects && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Proje</label>
                <Select
                  value={targetProjectId}
                  onValueChange={(v) => setTargetProjectId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(value: string) =>
                        projects.find((p) => p.id === value)?.name ??
                        "Proje seçin"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField
                control={form.control}
                name="prefix"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ön Ek</FormLabel>
                    <FormControl>
                      <Input placeholder="A" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="startNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Başlangıç No</FormLabel>
                    <FormControl>
                      <NumberInput
                        decimals={0}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="endNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Bitiş No</FormLabel>
                    <FormControl>
                      <NumberInput
                        decimals={0}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="floor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kat</FormLabel>
                    <FormControl>
                      <NumberInput
                        decimals={0}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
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
                        options={typeOptions}
                        placeholder="Tip seçin"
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
                        options={facadeOptions}
                        placeholder="Cephe seçin"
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
                      <NumberInput
                        decimals={1}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Örn: Ön ek &quot;A&quot;, başlangıç 1, bitiş 5 → A1, A2, A3, A4,
              A5 daireleri aynı kat/tip/cephe/alan ile oluşturulur. Toplu eklenen
              dairelerde plan zorunlu değildir; planı her dairenin kartından
              ekleyebilirsiniz.
            </p>
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                {isSubmitting ? "Ekleniyor..." : "Ekle"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

const LIST_KEY = "daireler";

// sessionStorage'daki kayıt (filtreler URL'de değil — bkz. lib/list-filter-storage).
type StoredDairelerFilters = { projectId: string; status: string; unitNo: string };

export function DairelerClient({
  projects,
  apartments,
  typeOptions,
  facadeOptions,
  canEdit,
  canDelete,
  canImport,
}: {
  projects: ProjectOption[];
  apartments: ApartmentRow[];
  typeOptions: string[];
  facadeOptions: string[];
  /** definitions.write — oluştur/düzenle. */
  canEdit: boolean;
  /** definitions.delete — sil. */
  canDelete: boolean;
  /** definitions.import — Excel'den içe aktar, toplu daire ekle. */
  canImport: boolean;
}) {
  const router = useRouter();
  const showRowActions = canEdit || canDelete;
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<ApartmentRow | null>(null);
  const [deleting, setDeleting] = useState<ApartmentRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUS);
  const [unitNoQuery, setUnitNoQuery] = useState("");
  // Proje filtresi istemci tarafında (sunucu tüm daireleri yükler); URL'de değil.
  const [selectedProjectId, setSelectedProjectId] = useState<string>(ALL_PROJECTS);
  const [filtersReady, setFiltersReady] = useState(false);

  // Kayıtlı filtreyi ilk boyamadan önce geri yükle; artık var olmayan proje ya da
  // geçersiz durum sessizce düşer.
  useLayoutEffect(() => {
    const stored = readListFilters<Partial<StoredDairelerFilters>>(LIST_KEY);
    if (stored) {
      const projectId = projects.some((p) => p.id === stored.projectId)
        ? (stored.projectId as string)
        : ALL_PROJECTS;
      const status = STATUS_OPTIONS.includes(stored.status as ApartmentStatus)
        ? (stored.status as string)
        : ALL_STATUS;
      // sessionStorage yalnız tarayıcıda okunur; ilk state'e koymak hydration
      // uyuşmazlığı yaratır — bu yüzden geri yükleme efektte (ilk boyamadan önce).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedProjectId(projectId);
      setStatusFilter(status);
      setUnitNoQuery(typeof stored.unitNo === "string" ? stored.unitNo : "");
    }
    setFiltersReady(true);
    // Yalnız ilk yüklemede.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Geri yüklenen filtre çizildikten sonra ilk HTML'deki gizlemeyi kaldır; her
  // değişiklikte kaydı güncelle (hepsi varsayılansa kaydı sil).
  useEffect(() => {
    if (!filtersReady) return;
    endListRestore();
    const isDefault =
      selectedProjectId === ALL_PROJECTS && statusFilter === ALL_STATUS && unitNoQuery === "";
    writeListFilters(
      LIST_KEY,
      isDefault
        ? null
        : ({
            projectId: selectedProjectId,
            status: statusFilter,
            unitNo: unitNoQuery,
          } satisfies StoredDairelerFilters)
    );
  }, [filtersReady, selectedProjectId, statusFilter, unitNoQuery]);
  useEffect(() => () => endListRestore(), []);

  const isAllProjects = selectedProjectId === ALL_PROJECTS;
  const filteredApartments = useMemo(() => {
    const q = unitNoQuery.trim().toLocaleLowerCase("tr-TR");
    return apartments.filter((a) => {
      if (selectedProjectId !== ALL_PROJECTS && a.projectId !== selectedProjectId)
        return false;
      if (statusFilter !== ALL_STATUS && deriveDisplayStatus(a) !== statusFilter)
        return false;
      if (q && !a.unitNo.toLocaleLowerCase("tr-TR").includes(q)) return false;
      return true;
    });
  }, [apartments, selectedProjectId, statusFilter, unitNoQuery]);

  function onProjectChange(projectId: string | null) {
    if (projectId) setSelectedProjectId(projectId);
  }

  function handleExportExcel() {
    downloadWorkbook(
      [
        {
          name: "Daireler",
          rows: filteredApartments.map((a) => ({
            ...(isAllProjects ? { Proje: a.projectName } : {}),
            "Daire No": a.unitNo,
            Kat: a.floor,
            Tip: a.type,
            Cephe: a.orientation ?? "",
            "Brüt m²": a.areaM2,
            "Liste Fiyatı (Brüt)": a.listPrice ?? "",
            "Liste Fiyatı (Net)": a.listPrice !== null ? calcListPriceNet(a.listPrice) : "",
            "Para Birimi": a.listPrice !== null ? a.listPriceCurrency : "",
            Durum: APARTMENT_STATUS_LABELS[deriveDisplayStatus(a)],
          })),
          // Birim aynı satırdaki "Para Birimi" sütununda (€ eki yok).
          numberColumns: ["Liste Fiyatı (Brüt)", "Liste Fiyatı (Net)"],
        },
      ],
      "daireler.xlsx"
    );
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(apartment: ApartmentRow) {
    setEditing(apartment);
    setFormOpen(true);
  }

  async function onConfirmDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    const result = await deleteApartment(deleting.id);
    setIsDeleting(false);

    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Daire silindi.");
      setDeleting(null);
    }
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
      <PageHeader
        icon={Home}
        title="Daireler"
        description="Proje bazında daire envanterini yönetin."
        actions={
          <>
            <Button variant="outline" onClick={handleExportExcel}>
              <Download className="h-4 w-4" />
              Excel&apos;e Aktar
            </Button>
            {!isAllProjects && (
              <a href={`/api/tanimlar/daireler/pdf?projectId=${selectedProjectId}`}>
                <Button variant="outline">
                  <FileText className="h-4 w-4" />
                  PDF İndir
                </Button>
              </a>
            )}
            {canImport && (
              <>
                <Link href="/tanimlar/daireler/ice-aktar">
                  <Button variant="outline">
                    <Upload className="h-4 w-4" />
                    Excel&apos;den İçe Aktar
                  </Button>
                </Link>
                <Button variant="outline" onClick={() => setBulkOpen(true)}>
                  <Layers className="h-4 w-4" />
                  Toplu Daire Ekle
                </Button>
              </>
            )}
            {canEdit && (
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Yeni Daire Ekle
                </Button>
            )}
          </>
        }
      />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:max-w-3xl">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Daire No</span>
            <Input
              value={unitNoQuery}
              onChange={(e) => setUnitNoQuery(e.target.value)}
              placeholder="Ara..."
              className="w-full"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Proje</span>
            <Select value={selectedProjectId} onValueChange={onProjectChange}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(value: string) =>
                    value === ALL_PROJECTS
                      ? "Tümü"
                      : projects.find((p) => p.id === value)?.name ?? value
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PROJECTS}>Tümü</SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Durum</span>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? ALL_STATUS)}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(value: string) =>
                    value === ALL_STATUS
                      ? "Tümü"
                      : APARTMENT_STATUS_LABELS[value] ?? value
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUS}>Tümü</SelectItem>
                {STATUS_OPTIONS.map((status) => (
                  <SelectItem key={status} value={status}>
                    {APARTMENT_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </FadeIn>

      {/* Kayıtlı filtre geri yüklenirken ilk HTML'de görünen iskelet (globals.css). */}
      <div
        data-list-skeleton
        aria-busy="true"
        aria-label="Liste yükleniyor"
        className="hidden card-surface p-3"
      >
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-8 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
      </div>

      <div data-list-results className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              {isAllProjects && <TableHead>Proje</TableHead>}
              <TableHead>Daire No</TableHead>
              <TableHead>Kat</TableHead>
              <TableHead>Tip</TableHead>
              <TableHead>Cephe</TableHead>
              <TableHead>Brüt m²</TableHead>
              <TableHead className="text-right">Liste Fiyatı (Brüt)</TableHead>
              <TableHead className="text-right">Liste Fiyatı (Net)</TableHead>
              <TableHead>Durum</TableHead>
              {showRowActions && (
                <TableHead className="w-24 text-right">İşlemler</TableHead>
              )}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredApartments.length === 0 && (
              <TableRow>
                <TableCell colSpan={showRowActions ? (isAllProjects ? 11 : 10) : (isAllProjects ? 10 : 9)}>
                  <EmptyState
                    icon={Home}
                    title="Daire bulunamadı"
                    description="Seçili filtrelere uyan bir daire bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {filteredApartments.map((apartment) => (
              <TableRow
                key={apartment.id}
                className="cursor-pointer"
                onClick={() => router.push(`/tanimlar/daireler/${apartment.id}`)}
              >
                {isAllProjects && (
                  <TableCell className="text-muted-foreground">
                    {apartment.projectName}
                  </TableCell>
                )}
                <TableCell className="font-medium">
                  <Link
                    href={`/tanimlar/daireler/${apartment.id}`}
                    className="hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {apartment.unitNo}
                  </Link>
                </TableCell>
                <TableCell>{apartment.floor}</TableCell>
                <TableCell>{apartment.type}</TableCell>
                <TableCell className="text-muted-foreground">
                  {apartment.orientation || "—"}
                </TableCell>
                <TableCell>{apartment.areaM2}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {apartment.listPrice !== null ? (
                    <Money value={apartment.listPrice} currency={apartment.listPriceCurrency} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {apartment.listPrice !== null ? (
                    <Money
                      value={calcListPriceNet(apartment.listPrice)}
                      currency={apartment.listPriceCurrency}
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={statusBadgeVariant(deriveDisplayStatus(apartment))}>
                    {APARTMENT_STATUS_LABELS[deriveDisplayStatus(apartment)]}
                  </Badge>
                </TableCell>
                {showRowActions && (
                  <TableCell className="text-right">
                    {canEdit && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(apartment);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    )}
                    {canDelete && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleting(apartment);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    )}
                  </TableCell>
                )}
                <TableCell className="text-right">
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {(canEdit || canImport) && (
        <>
          <ApartmentFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            editing={editing}
            projectId={selectedProjectId}
            projects={projects}
            typeOptions={typeOptions}
            facadeOptions={facadeOptions}
            onSaved={() => router.refresh()}
          />
          <BulkApartmentDialog
            open={bulkOpen}
            onOpenChange={setBulkOpen}
            projectId={selectedProjectId}
            projects={projects}
            typeOptions={typeOptions}
            facadeOptions={facadeOptions}
            onSaved={() => router.refresh()}
          />
        </>
      )}

      <Dialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Daireyi Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deleting?.unitNo}&quot; numaralı daireyi silmek istediğinize
            emin misiniz?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirmDelete}
              disabled={isDeleting} loading={isDeleting}
            >
              {isDeleting ? "Siliniyor..." : "Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
