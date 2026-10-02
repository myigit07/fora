"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Users, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { customerSchema, type CustomerFormValues } from "./schema";
import { formatPhoneForDisplay, phoneMatchesQuery } from "@/lib/phone";
import { createCustomer } from "./actions";

type CustomerSale = {
  id: string;
  contractId: string | null;
  status: "AKTIF" | "IPTAL";
  contractDate: string;
  projectId: string;
  projectName: string;
  unitNo: string;
  isCoOwned: boolean;
  ownershipPercent: number;
};

type CustomerRow = {
  id: string;
  name: string;
  nationality: string | null;
  passportNo: string | null;
  phone: string | null;
  email: string | null;
  sales: CustomerSale[];
};

type Option = { id: string; name: string };

const ALL = "__all__";

const PURCHASE_STATUS_OPTIONS = [
  { value: "active", label: "Aktif satışı olanlar" },
  { value: "none", label: "Hiç satışı olmayanlar" },
];

export function MusterilerClient({
  customers,
  projectOptions,
  nationalityOptions,
  canEdit,
}: {
  customers: CustomerRow[];
  projectOptions: Option[];
  nationalityOptions: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filters (client-side, combinable with AND — the list is unpaginated so all
  // rows are already present).
  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("");
  const [purchaseStatus, setPurchaseStatus] = useState("");
  const [nationality, setNationality] = useState("");
  const [from, setFrom] = useState<Date | undefined>(undefined);
  const [to, setTo] = useState<Date | undefined>(undefined);

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: "" },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTime = from ? new Date(from).setHours(0, 0, 0, 0) : null;
    const toTime = to ? new Date(to).setHours(23, 59, 59, 999) : null;

    return customers.filter((c) => {
      // Free-text: name and/or phone. Telefon rakam bazlı eşleşir (biçimden
      // bağımsız: "05321234567" kayıtlı "+90 532 123 45 67"yi bulur).
      if (q) {
        const hay = `${c.name} ${c.phone ?? ""}`.toLowerCase();
        if (!hay.includes(q) && !phoneMatchesQuery(c.phone, q)) return false;
      }
      // Proje: any of the customer's sales is in this project.
      if (projectId && !c.sales.some((s) => s.projectId === projectId)) {
        return false;
      }
      // Ana uyruk.
      if (nationality && (c.nationality?.trim() ?? "") !== nationality) {
        return false;
      }
      // Satın alma durumu.
      if (purchaseStatus === "active" && !c.sales.some((s) => s.status === "AKTIF")) {
        return false;
      }
      if (purchaseStatus === "none" && c.sales.length > 0) {
        return false;
      }
      // Sözleşme tarihi aralığı: any sale's contractDate falls in range.
      if (fromTime !== null || toTime !== null) {
        const inRange = c.sales.some((s) => {
          const t = new Date(s.contractDate).getTime();
          if (fromTime !== null && t < fromTime) return false;
          if (toTime !== null && t > toTime) return false;
          return true;
        });
        if (!inRange) return false;
      }
      return true;
    });
  }, [customers, search, projectId, nationality, purchaseStatus, from, to]);

  const hasActiveFilters =
    !!search || !!projectId || !!purchaseStatus || !!nationality || !!from || !!to;

  function clearFilters() {
    setSearch("");
    setProjectId("");
    setPurchaseStatus("");
    setNationality("");
    setFrom(undefined);
    setTo(undefined);
  }

  function openCreate() {
    form.reset({ name: "" });
    setFormOpen(true);
  }

  async function onSubmit(values: CustomerFormValues) {
    setIsSubmitting(true);
    const result = await createCustomer(values);
    setIsSubmitting(false);

    if (result.error || !result.id) {
      toast.error(result.error ?? "Müşteri eklenemedi.");
      return;
    }
    toast.success("Müşteri eklendi.");
    setFormOpen(false);
    // Jump straight to the new card so the rest of the details can be filled in.
    router.push(`/tanimlar/musteriler/${result.id}`);
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={Users}
          title="Müşteriler"
          description="Müşteri kartlarını görüntüleyin; fotoğraf, pasaport ve not tarihçesini yönetin."
          actions={
            canEdit && (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Yeni Müşteri Ekle
              </Button>
            )
          }
        />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Ad / Telefon</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ara..."
                className="w-full pl-8"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Proje</span>
            <Select
              value={projectId || ALL}
              onValueChange={(v) => setProjectId(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v
                      ? "Tümü"
                      : projectOptions.find((p) => p.id === v)?.name ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {projectOptions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Satın Alma Durumu</span>
            <Select
              value={purchaseStatus || ALL}
              onValueChange={(v) => setPurchaseStatus(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v
                      ? "Tümü"
                      : PURCHASE_STATUS_OPTIONS.find((o) => o.value === v)?.label ?? "Tümü"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {PURCHASE_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Ana Uyruk</span>
            <Select
              value={nationality || ALL}
              onValueChange={(v) => setNationality(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) => (v === ALL || !v ? "Tümü" : v)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {nationalityOptions.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme Başlangıç</span>
            <DatePicker value={from} onChange={setFrom} placeholder="Başlangıç" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme Bitiş</span>
            <DatePicker value={to} onChange={setTo} placeholder="Bitiş" />
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {filtered.length} / {customers.length} müşteri
          </span>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearFilters}>
              Temizle
            </Button>
          )}
        </div>
      </FadeIn>

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Ana Uyruk</TableHead>
              <TableHead>Daire Bilgisi</TableHead>
              <TableHead>Pasaport No</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>E-posta</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7}>
                  <EmptyState
                    icon={Users}
                    title={
                      customers.length === 0
                        ? "Henüz müşteri eklenmemiş"
                        : "Kayıt bulunamadı"
                    }
                    description={
                      customers.length === 0
                        ? "Yeni bir müşteri ekleyerek kart oluşturmaya başlayın."
                        : "Seçili filtrelere uyan bir müşteri bulunmuyor."
                    }
                  />
                </TableCell>
              </TableRow>
            )}
            {filtered.map((customer) => (
              <TableRow
                key={customer.id}
                className="cursor-pointer"
                onClick={() => router.push(`/tanimlar/musteriler/${customer.id}`)}
              >
                <TableCell className="font-medium">
                  <Link
                    href={`/tanimlar/musteriler/${customer.id}`}
                    className="hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {customer.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {customer.nationality || "—"}
                </TableCell>
                <TableCell>
                  {customer.sales.length === 0 ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {customer.sales.map((s) => (
                        <Link
                          key={s.id}
                          href={s.contractId ? `/sozlesmeler/${s.contractId}` : "/satislar"}
                          onClick={(e) => e.stopPropagation()}
                          className="text-sm text-primary hover:underline"
                        >
                          {s.projectName} — Daire {s.unitNo}
                          {s.isCoOwned && (
                            <span className="text-muted-foreground"> (Ortak %{s.ownershipPercent})</span>
                          )}
                          {s.status === "IPTAL" && (
                            <span className="text-muted-foreground"> (İptal)</span>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {customer.passportNo || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatPhoneForDisplay(customer.phone) || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {customer.email || "—"}
                </TableCell>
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
            <DialogTitle>Yeni Müşteri Ekle</DialogTitle>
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
                      <Input {...field} autoFocus />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <p className="text-xs text-muted-foreground">
                Kart oluşturulduktan sonra fotoğraf, pasaport ve diğer bilgileri
                ekleyebilirsiniz.
              </p>
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                  {isSubmitting ? "Kaydediliyor..." : "Kaydet ve Karta Git"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
