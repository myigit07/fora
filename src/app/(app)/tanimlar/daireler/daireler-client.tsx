"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Layers, Pencil, Trash2, Download, FileText, Home } from "lucide-react";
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

type ApartmentRow = {
  id: string;
  unitNo: string;
  floor: number;
  type: string;
  orientation: string | null;
  areaM2: string;
  status: "MUSAIT" | "SATILDI" | "REZERVE";
  projectName: string;
};

type ProjectOption = { id: string; name: string };

const STATUS_OPTIONS: ApartmentRow["status"][] = [
  "MUSAIT",
  "SATILDI",
  "REZERVE",
];

const ALL_PROJECTS = "__all__";
const ALL_STATUS = "__all__";

function statusBadgeVariant(status: ApartmentRow["status"]) {
  if (status === "MUSAIT") return "default";
  if (status === "SATILDI") return "destructive";
  return "secondary";
}

function ApartmentFormDialog({
  open,
  onOpenChange,
  editing,
  projectId,
  projects,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: ApartmentRow | null;
  projectId: string;
  projects: ProjectOption[];
  onSaved: () => void;
}) {
  const isAllProjects = projectId === ALL_PROJECTS;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState(
    isAllProjects ? "" : projectId
  );
  const form = useForm<ApartmentFormValues>({
    resolver: zodResolver(apartmentSchema),
    values: editing
      ? {
          unitNo: editing.unitNo,
          floor: editing.floor,
          type: editing.type,
          orientation: editing.orientation ?? "",
          areaM2: Number(editing.areaM2),
          status: editing.status,
        }
      : {
          unitNo: "",
          floor: 1,
          type: "",
          orientation: "",
          areaM2: 0,
          status: "MUSAIT",
        },
  });

  useEffect(() => {
    if (open && !editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTargetProjectId(isAllProjects ? "" : projectId);
    }
  }, [open, editing, isAllProjects, projectId]);

  async function onSubmit(values: ApartmentFormValues) {
    if (!editing && !targetProjectId) {
      toast.error("Lütfen bir proje seçin.");
      return;
    }
    setIsSubmitting(true);
    const result = editing
      ? await updateApartment(editing.id, values)
      : await createApartment(targetProjectId, values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(editing ? "Daire güncellendi." : "Daire eklendi.");
    onOpenChange(false);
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
                      <Input placeholder="2+1" {...field} />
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
                      <Input placeholder="Güney" {...field} />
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
                    <FormLabel>Alan (m²)</FormLabel>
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
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durum</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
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
                        {STATUS_OPTIONS.map((status) => (
                          <SelectItem key={status} value={status}>
                            {APARTMENT_STATUS_LABELS[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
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
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projects: ProjectOption[];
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
                      <Input placeholder="2+1" {...field} />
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
                      <Input placeholder="Güney" {...field} />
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
                    <FormLabel>Alan (m²)</FormLabel>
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
              A5 daireleri aynı kat/tip/cephe/alan ile oluşturulur.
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

export function DairelerClient({
  projects,
  selectedProjectId,
  apartments,
  canEdit,
}: {
  projects: ProjectOption[];
  selectedProjectId: string;
  apartments: ApartmentRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<ApartmentRow | null>(null);
  const [deleting, setDeleting] = useState<ApartmentRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUS);

  const isAllProjects = selectedProjectId === ALL_PROJECTS;
  const filteredApartments = useMemo(
    () =>
      statusFilter === ALL_STATUS
        ? apartments
        : apartments.filter((a) => a.status === statusFilter),
    [apartments, statusFilter]
  );

  function onProjectChange(projectId: string | null) {
    if (projectId) {
      router.push(`/tanimlar/daireler?projectId=${projectId}`);
    }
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
            "Alan (m²)": a.areaM2,
            Durum: APARTMENT_STATUS_LABELS[a.status],
          })),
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
            <Select value={selectedProjectId} onValueChange={onProjectChange}>
              <SelectTrigger className="w-56">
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
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? ALL_STATUS)}>
              <SelectTrigger className="w-36">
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
            {canEdit && (
              <>
                <Button variant="outline" onClick={() => setBulkOpen(true)}>
                  <Layers className="h-4 w-4" />
                  Toplu Daire Ekle
                </Button>
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Yeni Daire Ekle
                </Button>
              </>
            )}
          </>
        }
      />
      </FadeIn>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              {isAllProjects && <TableHead>Proje</TableHead>}
              <TableHead>Daire No</TableHead>
              <TableHead>Kat</TableHead>
              <TableHead>Tip</TableHead>
              <TableHead>Cephe</TableHead>
              <TableHead>Alan (m²)</TableHead>
              <TableHead>Durum</TableHead>
              {canEdit && (
                <TableHead className="w-24 text-right">İşlemler</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredApartments.length === 0 && (
              <TableRow>
                <TableCell colSpan={canEdit ? (isAllProjects ? 8 : 7) : (isAllProjects ? 7 : 6)}>
                  <EmptyState
                    icon={Home}
                    title="Daire bulunamadı"
                    description="Seçili filtrelere uyan bir daire bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {filteredApartments.map((apartment) => (
              <TableRow key={apartment.id}>
                {isAllProjects && (
                  <TableCell className="text-muted-foreground">
                    {apartment.projectName}
                  </TableCell>
                )}
                <TableCell className="font-medium">
                  {apartment.unitNo}
                </TableCell>
                <TableCell>{apartment.floor}</TableCell>
                <TableCell>{apartment.type}</TableCell>
                <TableCell className="text-muted-foreground">
                  {apartment.orientation || "—"}
                </TableCell>
                <TableCell>{apartment.areaM2}</TableCell>
                <TableCell>
                  <Badge variant={statusBadgeVariant(apartment.status)}>
                    {APARTMENT_STATUS_LABELS[apartment.status]}
                  </Badge>
                </TableCell>
                {canEdit && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => openEdit(apartment)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDeleting(apartment)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {canEdit && (
        <>
          <ApartmentFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            editing={editing}
            projectId={selectedProjectId}
            projects={projects}
            onSaved={() => router.refresh()}
          />
          <BulkApartmentDialog
            open={bulkOpen}
            onOpenChange={setBulkOpen}
            projectId={selectedProjectId}
            projects={projects}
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
