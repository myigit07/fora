"use client";

import { useEffect, useState } from "react";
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
import {
  companyBankAccountSchema,
  type CompanyBankAccountValues,
} from "./schema";
import { addCompanyBankAccount } from "./actions";

export function BankAccountDialog({
  open,
  onOpenChange,
  currencyOptions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currencyOptions: string[];
  onSaved: () => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<CompanyBankAccountValues>({
    resolver: zodResolver(companyBankAccountSchema),
    defaultValues: { currency: "", bankNameBranch: "", iban: "", swift: "" },
  });

  useEffect(() => {
    if (open) form.reset({ currency: "", bankNameBranch: "", iban: "", swift: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: CompanyBankAccountValues) {
    setIsSubmitting(true);
    const result = await addCompanyBankAccount(values);
    setIsSubmitting(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Banka hesabı eklendi.");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Banka Hesabı Ekle</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="currency"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Para Birimi</FormLabel>
                  <Select
                    value={field.value || undefined}
                    onValueChange={(v) => field.onChange(v ?? "")}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Para birimi seçin">
                          {(val: string) => (val ? val : "Para birimi seçin")}
                        </SelectValue>
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {currencyOptions.length === 0 ? (
                        <SelectItem value="__none__" disabled>
                          Seçenek yok
                        </SelectItem>
                      ) : (
                        currencyOptions.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="bankNameBranch"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Banka Adı – Şubesi</FormLabel>
                  <FormControl>
                    <Input placeholder="Örn. Ziraat Bankası – Kadıköy" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="iban"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>IBAN</FormLabel>
                  <FormControl>
                    <Input placeholder="TR00 0000 0000 0000 0000 0000 00" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="swift"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Swift Kodu</FormLabel>
                  <FormControl>
                    <Input placeholder="Örn. TCZBTR2A (opsiyonel)" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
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
