"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowLeft, FolderKanban, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { projectCardSchema, type ProjectCardFormValues } from "../schema";
import { updateProjectCard } from "../actions";

type ProjectCard = {
  id: string;
  name: string;
  description: string | null;
  province: string | null;
  district: string | null;
  neighborhood: string | null;
  ada: string | null;
  parsel: string | null;
  address: string | null;
  landAreaM2: number | null;
  projectType: string | null;
  blockCount: number | null;
  plannedCompletionDate: string | null;
  completionPercent: number;
  constructionStatus: string | null;
  siteFeatures: string[];
  storeFeatures: string[];
};

const PROJECT_TYPE_SUGGESTIONS = [
  "Kentsel dönüşüm",
  "Kat karşılığı",
  "Satın alınmış arsa",
];

export function ProjeKartiClient({
  project,
  totalApartments,
  typeBreakdown,
  siteFeatureOptions,
  storeFeatureOptions,
  canEdit,
}: {
  project: ProjectCard;
  totalApartments: number;
  typeBreakdown: { type: string; count: number }[];
  // Company's active SiteFeatureOption names + any deactivated-but-selected value
  // (withCurrent tolerance), computed server-side.
  siteFeatureOptions: string[];
  // Same for the StoreFeatureOption ("Dükkan özellikleri") catalog.
  storeFeatureOptions: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<ProjectCardFormValues>({
    resolver: zodResolver(projectCardSchema),
    defaultValues: {
      name: project.name,
      description: project.description ?? "",
      province: project.province ?? "",
      district: project.district ?? "",
      neighborhood: project.neighborhood ?? "",
      ada: project.ada ?? "",
      parsel: project.parsel ?? "",
      address: project.address ?? "",
      landAreaM2: project.landAreaM2 ?? undefined,
      projectType: project.projectType ?? "",
      blockCount: project.blockCount ?? undefined,
      plannedCompletionDate: project.plannedCompletionDate
        ? new Date(project.plannedCompletionDate)
        : undefined,
      completionPercent: project.completionPercent,
      constructionStatus: project.constructionStatus ?? "",
      // Names as stored (deduped server-side via parseSiteFeatures).
      siteFeatures: project.siteFeatures,
      storeFeatures: project.storeFeatures,
    },
  });

  async function onSubmit(values: ProjectCardFormValues) {
    setIsSaving(true);
    const result = await updateProjectCard(project.id, values);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Proje bilgileri güncellendi.");
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <Link
          href="/tanimlar/projeler"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Projeler
        </Link>
        <PageHeader
          icon={FolderKanban}
          title={project.name}
          description="Proje Kartı — konum, arsa, blok bilgileri, site özellikleri ve daire kırılımı."
        />
      </FadeIn>

      {/* Hesaplanan daire bilgileri */}
      <div className="card-surface p-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs text-muted-foreground">Toplam Daire Adedi</p>
            <p className="flex items-center gap-2 text-2xl font-semibold">
              <Building2 className="h-5 w-5 text-primary" />
              {totalApartments}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Projeye bağlı daire kayıtlarından otomatik hesaplanır.
            </p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs text-muted-foreground">Daire Tipi Kırılımı</p>
            {typeBreakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Henüz daire eklenmemiş.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {typeBreakdown.map((b) => (
                  <Badge key={b.type} variant="outline">
                    {b.type}: {b.count}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {/* Genel bilgiler */}
          <div className="card-surface p-4">
            <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
              Genel Bilgiler
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Proje Adı</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="projectType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Proje Tipi</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        list="project-type-options"
                        placeholder="Örn. Kentsel dönüşüm"
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <datalist id="project-type-options">
                      {PROJECT_TYPE_SUGGESTIONS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Açıklama</FormLabel>
                    <FormControl>
                      <Textarea {...field} disabled={!canEdit} rows={2} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Konum & arsa */}
          <div className="card-surface p-4">
            <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
              Konum &amp; Arsa
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField
                control={form.control}
                name="province"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>İl</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="district"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>İlçe</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="neighborhood"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Mahalle</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="ada"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ada</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="parsel"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Parsel</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="landAreaM2"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Arsa Alanı (m²)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? undefined : e.target.valueAsNumber
                          )
                        }
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 lg:col-span-3">
                    <FormLabel>Adres</FormLabel>
                    <FormControl>
                      <Textarea {...field} disabled={!canEdit} rows={2} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Yapı & ilerleme */}
          <div className="card-surface p-4">
            <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
              Yapı &amp; İlerleme
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField
                control={form.control}
                name="blockCount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Blok Adedi</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? undefined : e.target.valueAsNumber
                          )
                        }
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="plannedCompletionDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Planlanan Bitiş Tarihi</FormLabel>
                    <FormControl>
                      <DatePicker
                        value={field.value}
                        onChange={field.onChange}
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="completionPercent"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tamamlanma Durumu (%)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? 0 : e.target.valueAsNumber
                          )
                        }
                        disabled={!canEdit}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="constructionStatus"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 lg:col-span-3">
                    <FormLabel>Güncel Şantiye Durumu</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        disabled={!canEdit}
                        rows={2}
                        placeholder="Örn. Kaba inşaat tamamlandı, ince işler devam ediyor."
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Site özellikleri */}
          <div className="card-surface p-4">
            <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
              Site Özellikleri
            </h2>
            <FormField
              control={form.control}
              name="siteFeatures"
              render={({ field }) => {
                const selected = field.value ?? [];
                return (
                  <FormItem>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {siteFeatureOptions.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                          Tanımlı site özelliği yok.
                        </p>
                      )}
                      {siteFeatureOptions.map((feature) => {
                        const checked = selected.includes(feature);
                        return (
                          <label
                            key={feature}
                            className="flex items-center gap-2 text-sm"
                          >
                            <Checkbox
                              checked={checked}
                              disabled={!canEdit}
                              onCheckedChange={(value) => {
                                if (value) {
                                  field.onChange([...selected, feature]);
                                } else {
                                  field.onChange(selected.filter((f) => f !== feature));
                                }
                              }}
                            />
                            <span>{feature}</span>
                          </label>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />
          </div>

          {/* Dükkan özellikleri */}
          <div className="card-surface p-4">
            <h2 className="mb-3 font-heading text-sm font-semibold text-primary">
              Dükkan Özellikleri
            </h2>
            <FormField
              control={form.control}
              name="storeFeatures"
              render={({ field }) => {
                const selected = field.value ?? [];
                return (
                  <FormItem>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {storeFeatureOptions.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                          Tanımlı dükkan özelliği yok.
                        </p>
                      )}
                      {storeFeatureOptions.map((feature) => {
                        const checked = selected.includes(feature);
                        return (
                          <label
                            key={feature}
                            className="flex items-center gap-2 text-sm"
                          >
                            <Checkbox
                              checked={checked}
                              disabled={!canEdit}
                              onCheckedChange={(value) => {
                                if (value) {
                                  field.onChange([...selected, feature]);
                                } else {
                                  field.onChange(selected.filter((f) => f !== feature));
                                }
                              }}
                            />
                            <span>{feature}</span>
                          </label>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />
          </div>

          {canEdit && (
            <div>
              <Button type="submit" disabled={isSaving} loading={isSaving}>
                {isSaving ? "Kaydediliyor..." : "Bilgileri Kaydet"}
              </Button>
            </div>
          )}
        </form>
      </Form>
    </div>
  );
}
