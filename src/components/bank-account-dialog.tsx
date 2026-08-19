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
import { bankAccountSchema, type BankAccountValues } from "@/lib/bank-account-schema";
import { withCurrent } from "@/lib/with-current";

type AddResult = { error?: string; success?: true } | { success: true };

// Formats free input into a Turkish IBAN: the "TR" country prefix is FIXED — it
// always stays in the field (even when empty, and snaps back if the user tries
// to delete it). Only the (numeric) body is kept, capped at 24 digits, grouped
// every 4 characters with a space → "TR00 0000 0000 0000 0000 0000 00".
function formatIban(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 24);
  if (digits.length === 0) return "TR";
  return `TR${digits}`.replace(/(.{4})/g, "$1 ").trim();
}

export function IbanInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="off"
      placeholder="TR00 0000 0000 0000 0000 0000 00"
      value={value || "TR"}
      onChange={(e) => onChange(formatIban(e.target.value))}
    />
  );
}

// Shared "Banka Hesabı Ekle" modal for both the Firma Kartı and the Acente Kartı.
// The caller supplies the currency options and an `onAdd` action (company- or
// agent-scoped); the currency catalog + IBAN logic are reused, never forked.
export function BankAccountDialog({
  open,
  onOpenChange,
  currencyOptions,
  onAdd,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currencyOptions: string[];
  onAdd: (values: BankAccountValues) => Promise<AddResult>;
  onSaved: () => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<BankAccountValues>({
    resolver: zodResolver(bankAccountSchema),
    defaultValues: { currency: "", bankNameBranch: "", iban: "TR", swift: "" },
  });

  useEffect(() => {
    if (open) form.reset({ currency: "", bankNameBranch: "", iban: "TR", swift: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: BankAccountValues) {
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
                // Keep the currently-selected value representable even if it is
                // not in the active catalog (deactivated currency, etc.).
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
                    <IbanInput value={field.value} onChange={field.onChange} />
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
