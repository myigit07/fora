"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  Download,
  FileText,
  Users,
  Handshake,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { downloadWorkbook } from "@/lib/excel/export-workbook";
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
import { agentSchema, type AgentFormValues } from "./schema";
import { createAgent, updateAgent, deleteAgent } from "./actions";

type AgentRow = {
  id: string;
  name: string;
  firmName: string | null;
  phone: string | null;
  email: string | null;
};

export function EmlakcilarClient({
  agents,
  canEdit,
}: {
  agents: AgentRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AgentRow | null>(null);
  const [deleting, setDeleting] = useState<AgentRow | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const form = useForm<AgentFormValues>({
    resolver: zodResolver(agentSchema),
    defaultValues: {
      name: "",
      firmName: "",
      phone: "",
      email: "",
    },
  });

  function handleExportExcel() {
    downloadWorkbook(
      [
        {
          name: "Emlakçılar",
          rows: agents.map((a) => ({
            "Ad Soyad": a.name,
            Firma: a.firmName ?? "",
            Telefon: a.phone ?? "",
            "E-posta": a.email ?? "",
          })),
        },
      ],
      "emlakcilar.xlsx"
    );
  }

  function openCreate() {
    setEditing(null);
    form.reset({
      name: "",
      firmName: "",
      phone: "",
      email: "",
    });
    setFormOpen(true);
  }

  function openEdit(agent: AgentRow) {
    setEditing(agent);
    form.reset({
      name: agent.name,
      firmName: agent.firmName ?? "",
      phone: agent.phone ?? "",
      email: agent.email ?? "",
    });
    setFormOpen(true);
  }

  async function onSubmit(values: AgentFormValues) {
    setIsSubmitting(true);
    const result = editing
      ? await updateAgent(editing.id, values)
      : await createAgent(values);
    setIsSubmitting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(editing ? "Emlakçı güncellendi." : "Emlakçı eklendi.");
    setFormOpen(false);
    router.refresh();
  }

  async function onConfirmDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    const result = await deleteAgent(deleting.id);
    setIsDeleting(false);

    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Emlakçı silindi.");
      setDeleting(null);
    }
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
      <PageHeader
        icon={Handshake}
        title="Emlakçılar"
        description="İş birliği yaptığınız emlakçıları ve komisyon oranlarını yönetin."
        actions={
          <>
            <Button variant="outline" onClick={handleExportExcel}>
              <Download className="h-4 w-4" />
              Excel&apos;e Aktar
            </Button>
            <a href="/api/tanimlar/emlakcilar/pdf">
              <Button variant="outline">
                <FileText className="h-4 w-4" />
                PDF İndir
              </Button>
            </a>
            {canEdit && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Yeni Emlakçı Ekle
              </Button>
            )}
          </>
        }
      />
      </FadeIn>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Firma</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>E-posta</TableHead>
              {canEdit && (
                <TableHead className="w-24 text-right">İşlemler</TableHead>
              )}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.length === 0 && (
              <TableRow>
                <TableCell colSpan={canEdit ? 6 : 5}>
                  <EmptyState
                    icon={Users}
                    title="Henüz emlakçı eklenmemiş"
                    description="Yeni bir emlakçı ekleyerek listeyi oluşturmaya başlayın."
                  />
                </TableCell>
              </TableRow>
            )}
            {agents.map((agent) => (
              <TableRow
                key={agent.id}
                className="cursor-pointer"
                onClick={() => router.push(`/tanimlar/emlakcilar/${agent.id}`)}
              >
                <TableCell className="font-medium">
                  <Link
                    href={`/tanimlar/emlakcilar/${agent.id}`}
                    className="hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {agent.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {agent.firmName || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {agent.phone || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {agent.email || "—"}
                </TableCell>
                {canEdit && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(agent);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleting(agent);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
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
              {editing ? "Emlakçıyı Düzenle" : "Yeni Emlakçı Ekle"}
            </DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ad Soyad</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="firmName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Firma</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefon</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>E-posta</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                  {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Emlakçıyı Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deleting?.name}&quot; adlı emlakçıyı silmek istediğinize emin
            misiniz?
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
