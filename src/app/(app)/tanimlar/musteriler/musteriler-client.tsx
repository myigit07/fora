"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Users, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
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
import { createCustomer } from "./actions";

type CustomerRow = {
  id: string;
  name: string;
  nationality: string | null;
  passportNo: string | null;
  phone: string | null;
  email: string | null;
};

export function MusterilerClient({
  customers,
  canEdit,
}: {
  customers: CustomerRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: "" },
  });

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

      <div className="card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad Soyad</TableHead>
              <TableHead>Ana Uyruk</TableHead>
              <TableHead>Pasaport No</TableHead>
              <TableHead>Telefon</TableHead>
              <TableHead>E-posta</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  <EmptyState
                    icon={Users}
                    title="Henüz müşteri eklenmemiş"
                    description="Yeni bir müşteri ekleyerek kart oluşturmaya başlayın."
                  />
                </TableCell>
              </TableRow>
            )}
            {customers.map((customer) => (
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
                <TableCell className="text-muted-foreground">
                  {customer.passportNo || "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {customer.phone || "—"}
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
