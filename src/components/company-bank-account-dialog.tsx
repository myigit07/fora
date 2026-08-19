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
} from "@/lib/bank-account-schema";
import { withCurrent } from "@/lib/with-current";
import { IbanInput } from "@/components/bank-account-dialog";

type AddResult = { error?: string; success?: true } | { success: true };

const EMPTY: CompanyBankAccountValues = {
  currency: "",
  bankName: "",
  branchName: "",
  accountName: "",
  bankAddress: "",
  iban: "TR",
  swift: "",
};

// Firma Kartı "Banka Hesabı Ekle" modal — the 6-field variant (Banka Adı, Şube
// Adı, Swift, Hesap Adı, IBAN, Banka Adresi). Separate from the shared
// BankAccountDialog (which the Acente Kartı keeps) because the two entities'
// bank-account shapes intentionally diverge; the currency catalog + IBAN input
// are reused, not forked.
export function CompanyBankAccountDialog({
  open,
  onOpenChange,
  currencyOptions,
  onAdd,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currencyOptions: string[];
  onAdd: (values: CompanyBankAccountValues) => Promise<AddResult>;
  onSaved: () => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<CompanyBankAccountValues>({
    resolver: zodResolver(companyBankAccountSchema),
    defaultValues: EMPTY,
  });

  useEffect(() => {
    if (open) form.reset(EMPTY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: CompanyBankAccountValues) {
    setIsSubmitting(true);
    const result = await onAdd(values);
    setIsSubmitting(false);
    if ("error" in result && result.error) {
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
              render={({ field }) => {
                // Keep the current value representable even if it is not in the
                // active catalog (deactivated currency, etc.).
                const currencyList = withCurrent(currencyOptions, field.value);
                return (
                  <FormItem>
                    <FormLabel>Para Birimi</FormLabel>
                    <Select
                      value={field.value}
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
                        {currencyList.length === 0 ? (
                          <SelectItem value="__none__" disabled>
                            Seçenek yok
                          </SelectItem>
                        ) : (
                          currencyList.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />
            <FormField
              control={form.control}
              name="bankName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Banka Adı</FormLabel>
                  <FormControl>
                    <Input placeholder="Örn. Ziraat Bankası" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="branchName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Şube Adı</FormLabel>
                  <FormControl>
                    <Input placeholder="Örn. Kadıköy (opsiyonel)" {...field} />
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
            <FormField
              control={form.control}
              name="accountName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Hesap Adı</FormLabel>
                  <FormControl>
                    <Input placeholder="Hesap sahibi adı (opsiyonel)" {...field} />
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
                    <IbanInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="bankAddress"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Banka Adresi</FormLabel>
                  <FormControl>
                    <Input placeholder="Banka adresi (opsiyonel)" {...field} />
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
