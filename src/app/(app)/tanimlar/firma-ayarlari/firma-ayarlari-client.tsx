"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Building } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { companyNameSchema, type CompanyNameValues } from "./schema";
import { updateCompanyName, uploadCompanyLogo } from "./actions";

export function FirmaAyarlariClient({
  company,
  canEdit,
}: {
  company: { name: string; logoUrl: string | null };
  canEdit: boolean;
}) {
  const router = useRouter();
  const [isSavingName, setIsSavingName] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [logoUrl, setLogoUrl] = useState(company.logoUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<CompanyNameValues>({
    resolver: zodResolver(companyNameSchema),
    defaultValues: { name: company.name },
  });

  async function onSubmitName(values: CompanyNameValues) {
    setIsSavingName(true);
    const result = await updateCompanyName(values);
    setIsSavingName(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Firma adı güncellendi.");
    router.refresh();
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.set("file", file);

    setIsUploading(true);
    const result = await uploadCompanyLogo(formData);
    setIsUploading(false);

    if (result.error) {
      toast.error(result.error);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    toast.success("Logo güncellendi.");
    setLogoUrl(result.logoUrl ?? null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-gradient-primary">Firma Ayarları</h1>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-primary">Firma Adı</h2>
        {canEdit ? (
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmitName)}
              className="flex max-w-md items-end gap-3"
            >
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel>Firma Adı</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={isSavingName} loading={isSavingName}>
                {isSavingName ? "Kaydediliyor..." : "Kaydet"}
              </Button>
            </form>
          </Form>
        ) : (
          <p className="text-sm">{company.name}</p>
        )}
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-primary">Firma Logosu</h2>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-lg border bg-muted/30">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt="Firma logosu"
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <Building className="h-8 w-8 text-muted-foreground" />
            )}
          </div>
          {canEdit && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoChange}
                disabled={isUploading}
                className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                PNG veya JPEG — maksimum 2 MB.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
