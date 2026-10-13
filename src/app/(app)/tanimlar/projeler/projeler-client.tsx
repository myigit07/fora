"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, FolderKanban, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { projectSchema, type ProjectFormValues } from "./schema";
import { createProject, updateProject, deleteProject } from "./actions";

type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  projectType: string | null;
  blockCount: number | null;
  completionPercent: number;
  _count: { apartments: number };
};

export function ProjelerClient({
  projects,
  canEdit,
  canDelete,
}: {
  projects: ProjectRow[];
  /** definitions.write — oluştur/düzenle. */
  canEdit: boolean;
  /** definitions.delete — sil. */
  canDelete: boolean;
}) {
  const router = useRouter();
  const showRowActions = canEdit || canDelete;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectRow | null>(null);
  const [deleting, setDeleting] = useState<ProjectRow | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: "", description: "" },
  });

  function openCreate() {
    setEditing(null);
    form.reset({ name: "", description: "" });
    setFormOpen(true);
  }

  function openEdit(project: ProjectRow) {
    setEditing(project);
    form.reset({ name: project.name, description: project.description ?? "" });
    setFormOpen(true);
  }

  async function onSubmit(values: ProjectFormValues) {
    setIsSubmitting(true);

    // Editing = quick inline update (name + description only), stay on the list.
    if (editing) {
      const result = await updateProject(editing.id, values);
      setIsSubmitting(false);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Proje güncellendi.");
      setFormOpen(false);
      router.refresh();
      return;
    }

    // Creating jumps to the full card so the rest of the detail can be filled in.
    const result = await createProject(values);
    setIsSubmitting(false);
    if (result.error || !result.id) {
      toast.error(result.error ?? "Proje eklenemedi.");
      return;
    }
    toast.success("Proje eklendi.");
    setFormOpen(false);
    router.push(`/tanimlar/projeler/${result.id}`);
  }

  async function onConfirmDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    const result = await deleteProject(deleting.id);
    setIsDeleting(false);

    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Proje silindi.");
      setDeleting(null);
    }
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={FolderKanban}
          title="Projeler"
          description="Proje kartlarını yönetin; konum, arsa, blok bilgileri ve daire kırılımı."
          actions={
            canEdit && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Yeni Proje Ekle
              </Button>
            )
          }
        />
      </FadeIn>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje Adı</TableHead>
              <TableHead>Proje Tipi</TableHead>
              <TableHead>Blok</TableHead>
              <TableHead>Daire Sayısı</TableHead>
              <TableHead>Tamamlanma</TableHead>
              {showRowActions && (
                <TableHead className="w-24 text-right">İşlemler</TableHead>
              )}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={showRowActions ? 7 : 6}
                  className="text-center text-muted-foreground"
                >
                  Henüz proje eklenmemiş.
                </TableCell>
              </TableRow>
            )}
            {projects.map((project) => (
              <TableRow
                key={project.id}
                className="cursor-pointer"
                onClick={() => router.push(`/tanimlar/projeler/${project.id}`)}
              >
                <TableCell className="font-medium">
                  <Link
                    href={`/tanimlar/projeler/${project.id}`}
                    className="hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {project.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {project.projectType || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {project.blockCount ?? "—"}
                </TableCell>
                <TableCell>{project._count.apartments}</TableCell>
                <TableCell className="text-muted-foreground">
                  %{project.completionPercent}
                </TableCell>
                {showRowActions && (
                  <TableCell className="text-right">
                    {canEdit && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(project);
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
                        setDeleting(project);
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

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? "Projeyi Düzenle" : "Yeni Proje Ekle"}
            </DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Proje Adı</FormLabel>
                    <FormControl>
                      <Input {...field} autoFocus />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Açıklama</FormLabel>
                    <FormControl>
                      <Textarea {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {!editing && (
                <p className="text-xs text-muted-foreground">
                  Kart oluşturulduktan sonra konum, arsa, blok ve site
                  özelliklerini ekleyebilirsiniz.
                </p>
              )}
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                  {isSubmitting
                    ? "Kaydediliyor..."
                    : editing
                      ? "Kaydet"
                      : "Kaydet ve Karta Git"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Projeyi Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deleting?.name}&quot; adlı projeyi silmek istediğinize emin misiniz?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirmDelete}
              disabled={isDeleting}
              loading={isDeleting}
            >
              {isDeleting ? "Siliniyor..." : "Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
