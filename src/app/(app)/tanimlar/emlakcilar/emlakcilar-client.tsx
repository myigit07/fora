"use client";

import { useMemo, useState } from "react";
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
import { formatPhoneForDisplay } from "@/lib/phone";
import { createAgent, updateAgent, deleteAgent } from "./actions";
import { PhoneInput } from "@/components/phone-input";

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
  canDelete,
}: {
  agents: AgentRow[];
  /** definitions.write — oluştur/düzenle. */
  canEdit: boolean;
  /** definitions.delete — sil. */
  canDelete: boolean;
}) {
  const router = useRouter();
  const showRowActions = canEdit || canDelete;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AgentRow | null>(null);
  const [deleting, setDeleting] = useState<AgentRow | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const [firmQuery, setFirmQuery] = useState("");

  const filteredAgents = useMemo(() => {
    const nq = nameQuery.trim().toLocaleLowerCase("tr-TR");
    const fq = firmQuery.trim().toLocaleLowerCase("tr-TR");
    return agents.filter((a) => {
      if (nq && !a.name.toLocaleLowerCase("tr-TR").includes(nq)) return false;
      if (fq && !(a.firmName ?? "").toLocaleLowerCase("tr-TR").includes(fq))
        return false;
      return true;
    });
  }, [agents, nameQuery, firmQuery]);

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
          name: "Acenteler",
          rows: agents.map((a) => ({
            "Ad Soyad": a.name,
            Firma: a.firmName ?? "",
            Telefon: formatPhoneForDisplay(a.phone),
            "E-posta": a.email ?? "",
          })),
        },
      ],
      "acenteler.xlsx"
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
    toast.success(editing ? "Acente güncellendi." : "Acente eklendi.");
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
      toast.success("Acente silindi.");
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
        title="Acenteler"
        description="İş birliği yaptığınız acenteleri ve komisyon oranlarını yönetin."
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
                Yeni Acente Ekle
              </Button>
            )}
          </>
        }
      />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Ad Soyad</span>
            <Input
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="Ara..."
              className="w-full"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Firma</span>
            <Input
              value={firmQuery}
              onChange={(e) => setFirmQuery(e.target.value)}
              placeholder="Ara..."
              className="w-full"
            />
          </div>
        </div>
      </FadeIn>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Firma</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>E-posta</TableHead>
              {showRowActions && (
                <TableHead className="w-24 text-right">İşlemler</TableHead>
              )}
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAgents.length === 0 && (
              <TableRow>
                <TableCell colSpan={showRowActions ? 6 : 5}>
                  <EmptyState
                    icon={Users}
                    title={
                      agents.length === 0
                        ? "Henüz acente eklenmemiş"
                        : "Sonuç bulunamadı"
                    }
                    description={
                      agents.length === 0
                        ? "Yeni bir acente ekleyerek listeyi oluşturmaya başlayın."
                        : "Seçili filtrelere uyan bir acente bulunmuyor."
                    }
                  />
                </TableCell>
              </TableRow>
            )}
            {filteredAgents.map((agent) => (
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
                  {formatPhoneForDisplay(agent.phone) || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {agent.email || "—"}
                </TableCell>
                {showRowActions && (
                  <TableCell className="text-right">
                    {canEdit && (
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
                    )}
                    {canDelete && (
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
              {editing ? "Acenteyi Düzenle" : "Yeni Acente Ekle"}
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
                      <PhoneInput value={field.value} onChange={field.onChange} />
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
            <DialogTitle>Acenteyi Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deleting?.name}&quot; adlı acenteyi silmek istediğinize emin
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
