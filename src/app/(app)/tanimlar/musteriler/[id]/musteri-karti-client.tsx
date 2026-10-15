"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import {
  ArrowLeft,
  User as UserIcon,
  FileText,
  History,
  Home,
  Trash2,
  IdCard,
  Download,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MoneyWithEur } from "@/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CONTRACT_LANGUAGE_LABELS,
  type ContractLanguageAvailability,
} from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import {
  BundledContractButton,
  type BundledSaleOption,
} from "./bundled-contract-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { customerSchema, type CustomerFormValues } from "../schema";
import {
  updateCustomer,
  uploadCustomerPhoto,
  uploadCustomerPassportPdf,
  removeCustomerPhoto,
  removeCustomerPassportPdf,
  addCustomerNote,
} from "../actions";
import { NoteHistoryDialog, type CustomerNoteEntry } from "./note-history-dialog";
import { PhoneInput } from "@/components/phone-input";

type CustomerCard = {
  id: string;
  name: string;
  nationality: string | null;
  dateOfBirth: string | null;
  motherName: string | null;
  fatherName: string | null;
  passportNo: string | null;
  passportCountry: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  hasPhoto: boolean;
  hasPassportPdf: boolean;
};

type BundledContractEntry = {
  id: string;
  fileName: string;
  generatedAt: string;
  generatedByName: string;
  // Sözleşme dili (null on rows generated before the language picker).
  language: ContractLanguage | null;
  downloadUrl: string | null;
};

type SaleSummary = {
  id: string;
  apartmentId: string;
  unitNo: string;
  projectName: string;
  /** Sözleşme biriminde satış fiyatı + birim + EUR karşılığı (sözleşme kuruyla). */
  salePriceEur: number;
  currency: string;
  salePriceInEur: number;
  status: "AKTIF" | "IPTAL";
  isCoOwned: boolean;
  ownershipPercent: number;
};

export function MusteriKartiClient({
  customer,
  photoUrl,
  passportUrl,
  notes,
  canEdit,
  canNote,
  canWord,
  canOpenCompany,
  bundledSales,
  saleSummaries,
  topluLanguages,
  bundledHistory,
}: {
  customer: CustomerCard;
  photoUrl: string | null;
  passportUrl: string | null;
  notes: CustomerNoteEntry[];
  /** customer.write — alanlar, kaydet, fotoğraf/pasaport yükle-kaldır. */
  canEdit: boolean;
  /** note.add — not ekleme (tüm roller). */
  canNote: boolean;
  /** contract.word.generate — Toplu Sözleşme Oluştur. */
  canWord: boolean;
  /** company.view — şablon uyarısındaki Firma Kartı bağlantısı. */
  canOpenCompany: boolean;
  bundledSales: BundledSaleOption[];
  saleSummaries: SaleSummary[];
  topluLanguages: ContractLanguageAvailability;
  bundledHistory: BundledContractEntry[];
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingPassport, setIsUploadingPassport] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const passportInputRef = useRef<HTMLInputElement>(null);

  const currentNote = notes[0] ?? null;

  // One "Daire Kartına Git" button per distinct apartment the customer owns
  // (a customer can own several apartments across projects).
  const apartmentTargets = Array.from(
    new Map(saleSummaries.map((s) => [s.apartmentId, s])).values()
  );
  const hasHeaderActions =
    apartmentTargets.length > 0 || (canWord && bundledSales.length >= 2);

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: customer.name,
      nationality: customer.nationality ?? "",
      dateOfBirth: customer.dateOfBirth ? new Date(customer.dateOfBirth) : undefined,
      motherName: customer.motherName ?? "",
      fatherName: customer.fatherName ?? "",
      passportNo: customer.passportNo ?? "",
      passportCountry: customer.passportCountry ?? "",
      address: customer.address ?? "",
      phone: customer.phone ?? "",
      email: customer.email ?? "",
    },
  });

  async function onSubmit(values: CustomerFormValues) {
    setIsSaving(true);
    const result = await updateCustomer(customer.id, values);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Müşteri bilgileri güncellendi.");
    router.refresh();
  }

  async function handleFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "photo" | "passport"
  ) {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.set("customerId", customer.id);
    formData.set("file", file);

    const setUploading = kind === "photo" ? setIsUploadingPhoto : setIsUploadingPassport;
    const action = kind === "photo" ? uploadCustomerPhoto : uploadCustomerPassportPdf;
    const inputRef = kind === "photo" ? photoInputRef : passportInputRef;

    setUploading(true);
    const result = await action(formData);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(kind === "photo" ? "Fotoğraf yüklendi." : "Pasaport PDF'i yüklendi.");
    router.refresh();
  }

  async function handleRemoveFile(kind: "photo" | "passport") {
    const action = kind === "photo" ? removeCustomerPhoto : removeCustomerPassportPdf;
    const result = await action(customer.id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(kind === "photo" ? "Fotoğraf kaldırıldı." : "Pasaport PDF'i kaldırıldı.");
    router.refresh();
  }

  async function handleAddNote() {
    const content = noteContent.trim();
    if (!content) {
      toast.error("Not içeriği boş olamaz.");
      return;
    }
    setIsAddingNote(true);
    const result = await addCustomerNote(customer.id, { content });
    setIsAddingNote(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Not kaydedildi.");
    setNoteContent("");
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <Link
          href="/tanimlar/musteriler"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Müşteriler
        </Link>
        <PageHeader
          icon={IdCard}
          title={customer.name}
          description="Müşteri Kartı — kişisel bilgiler, belgeler ve not tarihçesi."
          actions={
            hasHeaderActions ? (
              <div className="flex flex-wrap items-center gap-2">
                {apartmentTargets.map((a) => (
                  <Link
                    key={a.apartmentId}
                    href={`/tanimlar/daireler/${a.apartmentId}`}
                  >
                    <Button variant="outline" size="sm">
                      <Home className="h-4 w-4" />
                      {a.unitNo} Kartına Git
                    </Button>
                  </Link>
                ))}
                {canWord && bundledSales.length >= 2 && (
                  <BundledContractButton
                    customerId={customer.id}
                    sales={bundledSales}
                    languages={topluLanguages}
                    canOpenCompany={canOpenCompany}
                  />
                )}
              </div>
            ) : undefined
          }
        />
      </FadeIn>

      {saleSummaries.length > 0 && (
        <div className="card-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Satış Bilgileri
          </h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proje</TableHead>
                <TableHead>Daire No</TableHead>
                <TableHead>Satış Fiyatı</TableHead>
                <TableHead>Durum</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saleSummaries.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.projectName}</TableCell>
                  <TableCell>
                    <Link
                      href={`/tanimlar/daireler/${s.apartmentId}`}
                      className="font-medium hover:underline"
                    >
                      {s.unitNo}
                    </Link>
                    {s.isCoOwned && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        Ortak alıcı · %{s.ownershipPercent}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <MoneyWithEur value={s.salePriceEur} currency={s.currency} eur={s.salePriceInEur} />
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.status === "AKTIF" ? "success" : "danger"}>
                      {s.status === "AKTIF" ? "Aktif" : "İptal"}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Fotoğraf */}
        <div className="card-surface flex flex-col items-center gap-3 p-4">
          <h2 className="self-start text-sm font-semibold text-foreground">
            Fotoğraf
          </h2>
          <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-full border bg-muted/30">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrl}
                alt={`${customer.name} fotoğrafı`}
                className="h-full w-full object-cover"
              />
            ) : customer.hasPhoto ? (
              <span className="px-2 text-center text-xs text-muted-foreground">
                Fotoğraf görüntülenemedi
              </span>
            ) : (
              <UserIcon className="h-12 w-12 text-muted-foreground" />
            )}
          </div>
          {canEdit && (
            <div className="w-full space-y-2">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => handleFileChange(e, "photo")}
                disabled={isUploadingPhoto}
                className="block w-full text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
              />
              <p className="text-xs text-muted-foreground">PNG veya JPG — maksimum 3 MB.</p>
              {customer.hasPhoto && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveFile("photo")}
                >
                  <Trash2 className="h-4 w-4" />
                  Fotoğrafı Kaldır
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Kişisel bilgiler formu */}
        <div className="card-surface p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Kişisel Bilgiler
          </h2>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="grid gap-4 sm:grid-cols-2"
            >
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ad Soyad</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="dateOfBirth"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Doğum Tarihi</FormLabel>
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
                name="nationality"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ana Uyruk</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="motherName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Anne Adı</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="fatherName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Baba Adı</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="passportNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Pasaport No</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="passportCountry"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Pasaport Ülkesi</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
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
                      <PhoneInput value={field.value} onChange={field.onChange} disabled={!canEdit} />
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
                      <Input type="email" {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Adres</FormLabel>
                    <FormControl>
                      <Textarea {...field} disabled={!canEdit} rows={2} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {canEdit && (
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={isSaving} loading={isSaving}>
                    {isSaving ? "Kaydediliyor..." : "Bilgileri Kaydet"}
                  </Button>
                </div>
              )}
            </form>
          </Form>
        </div>
      </div>

      {/* Pasaport PDF */}
      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Pasaport PDF&apos;i
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          {customer.hasPassportPdf ? (
            passportUrl ? (
              <a href={passportUrl} target="_blank" rel="noopener noreferrer">
                <Button type="button" variant="outline">
                  <FileText className="h-4 w-4" />
                  Pasaportu Görüntüle
                </Button>
              </a>
            ) : (
              <span className="text-sm text-muted-foreground">
                Belge görüntülenemedi (depolama yapılandırması).
              </span>
            )
          ) : (
            <span className="text-sm text-muted-foreground">
              Henüz pasaport belgesi eklenmemiş.
            </span>
          )}
          {canEdit && customer.hasPassportPdf && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleRemoveFile("passport")}
            >
              <Trash2 className="h-4 w-4" />
              Kaldır
            </Button>
          )}
        </div>
        {canEdit && (
          <div className="mt-3">
            <input
              ref={passportInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              onChange={(e) => handleFileChange(e, "passport")}
              disabled={isUploadingPassport}
              className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, PNG veya JPG — maksimum 10 MB.
            </p>
          </div>
        )}
      </div>

      {/* Müşteri notu */}
      <div className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Müşteri Notu</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHistoryOpen(true)}
          >
            <History className="h-4 w-4" />
            Müşteri Not Tarihçesi
          </Button>
        </div>

        {currentNote ? (
          <div className="rounded-lg border bg-muted/20 p-3 text-sm">
            <p className="whitespace-pre-wrap break-words">{currentNote.content}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>
                {format(new Date(currentNote.createdAt), "dd MMMM yyyy HH:mm", {
                  locale: tr,
                })}
              </span>
              <span aria-hidden>•</span>
              <span>{currentNote.createdByName}</span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Henüz not eklenmemiş.</p>
        )}

        {canNote && (
          <div className="mt-3 space-y-2">
            <Textarea
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Yeni not ekleyin. Kaydettiğinizde mevcut not tarihçeye eklenir."
              rows={3}
              disabled={isAddingNote}
            />
            <Button
              type="button"
              onClick={handleAddNote}
              disabled={isAddingNote}
              loading={isAddingNote}
            >
              {isAddingNote ? "Kaydediliyor..." : "Notu Kaydet"}
            </Button>
          </div>
        )}
      </div>

      {bundledSales.length >= 2 && (
        <div className="card-surface p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <FileText className="h-4 w-4" />
            Toplu Sözleşme Geçmişi
          </h2>
          {bundledHistory.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Henüz toplu sözleşme oluşturulmadı"
              description={
                canWord
                  ? 'Yukarıdaki "Toplu Sözleşme Oluştur" ile bu müşterinin daireleri için tek bir Word sözleşmesi oluşturabilirsiniz.'
                  : "Bu müşteri için henüz bir toplu sözleşme oluşturulmamış."
              }
            />
          ) : (
            <ul className="space-y-2">
              {bundledHistory.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-sm font-medium">
                        {c.fileName}
                      </span>
                      <Badge variant="secondary" className="shrink-0">
                        Toplu Sözleşme
                      </Badge>
                      {c.language && (
                        <Badge variant="outline" className="shrink-0">
                          {CONTRACT_LANGUAGE_LABELS[c.language]}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(c.generatedAt).toLocaleString("tr-TR")} •{" "}
                      {c.generatedByName}
                    </p>
                  </div>
                  {c.downloadUrl ? (
                    <a href={c.downloadUrl} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4" />
                        İndir
                      </Button>
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Dosya görüntülenemedi (depolama yapılandırması).
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <NoteHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} notes={notes} />
    </div>
  );
}
