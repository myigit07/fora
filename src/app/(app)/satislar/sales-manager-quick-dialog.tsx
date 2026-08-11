"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  quickSalesManagerSchema,
  type QuickSalesManagerValues,
} from "../tanimlar/kullanicilar/schema";
import { createQuickSalesManager } from "../tanimlar/kullanicilar/actions";

export function SalesManagerQuickDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (user: { id: string; name: string }) => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<QuickSalesManagerValues>({
    resolver: zodResolver(quickSalesManagerSchema),
    defaultValues: { name: "" },
  });

  async function onSubmit(values: QuickSalesManagerValues) {
    setIsSubmitting(true);
    const result = await createQuickSalesManager(values);
    setIsSubmitting(false);

    if (!("user" in result) || !result.user) {
      toast.error(result.error ?? "Satış temsilcisi eklenemedi.");
      return;
    }
    toast.success("Satış temsilcisi eklendi.");
    form.reset({ name: "" });
    onOpenChange(false);
    onCreated(result.user);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Yeni Satış Temsilcisi Ekle</DialogTitle>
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
                    <Input autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Bu kayıt sisteme giriş yapamaz; yalnızca satışlarda satış temsilcisi
              olarak seçilebilir. Daha sonra Kartlar &gt; Kullanıcılar sayfasından
              e-posta ve şifre verilerek gerçek hesaba çevrilebilir.
            </p>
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
