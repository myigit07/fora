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
  Handshake,
  FileText,
  History,
  Landmark,
  MapPin,
  Plus,
  Trash2,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Money, MoneyWithEur } from "@/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { EmptyState } from "@/components/ui/empty-state";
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
import { BankAccountDialog } from "@/components/bank-account-dialog";
import { agentCardSchema, type AgentCardValues } from "../schema";
import {
  updateAgentCard,
  uploadAgentSignatureCircular,
  removeAgentSignatureCircular,
  addAgentNote,
  addAgentBankAccount,
  deleteAgentBankAccount,
  addAgentOfficeAddress,
  deleteAgentOfficeAddress,
} from "../actions";
import { NoteHistoryDialog, type AgentNoteEntry } from "./note-history-dialog";
import { CommissionPaymentsSection } from "./commission-payments-section";
import { AgentCommissionPaymentDialog } from "./agent-commission-payment-dialog";
import type { AgentCommissionTarget } from "@/lib/agent-commissions";
import {
  commissionPaymentFiltersToQuery,
  type CommissionPaymentFilters,
  type CommissionPaymentListRow,
} from "@/lib/commission-payment-list";
import { PhoneInput } from "@/components/phone-input";

type BankAccount = {
  id: string;
  currency: string;
  bankNameBranch: string;
  iban: string;
  swift: string | null;
};

type OfficeAddress = {
  id: string;
  label: string | null;
  address: string;
};

type AgentCard = {
  id: string;
  name: string;
  firmName: string | null;
  phone: string | null;
  email: string | null;
  taxNo: string | null;
  legalAddress: string | null;
  collectionAuthorizedPerson: string | null;
  commissionRateNote: string | null;
  hasSignatureCircular: boolean;
};

type SaleCommissionRow = {
  id: string;
  contractId: string | null;
  projectName: string;
  unitNo: string;
  contractDate: string;
  currentSalesRepNames: string | null;
  salePriceEur: number;
  commissionAmountEur: number;
  commissionPaidEur: number;
  commissionRemainingEur: number;
  // Satırlar SÖZLEŞME biriminde + (EUR); toplamlar EUR (farklı birimler toplanmaz).
  currency: string;
  salePrice: number;
  commissionAmount: number;
  commissionPaid: number;
  commissionRemaining: number;
};

export function AcenteKartiClient({
  agent,
  signatureUrl,
  bankAccounts,
  officeAddresses,
  notes,
  currencyOptions,
  canEdit,
  canPay,
  canNote,
  salesCommissions,
  commissionPayments,
  commissionTargets,
}: {
  agent: AgentCard;
  signatureUrl: string | null;
  bankAccounts: BankAccount[];
  officeAddresses: OfficeAddress[];
  notes: AgentNoteEntry[];
  currencyOptions: string[];
  /** definitions.write — alanlar, banka hesabı, ofis adresi, imza sirküleri. */
  canEdit: boolean;
  /** payment.write — Komisyon Ödemesi ekle/düzenle/sil. */
  canPay: boolean;
  /** note.add — not ekleme (tüm roller). */
  canNote: boolean;
  salesCommissions: SaleCommissionRow[];
  commissionPayments: CommissionPaymentListRow[];
  /** "Komisyon Ödemesi Ekle" seçicisi (aktif, Acente İle, iptal edilmemiş satışlar). */
  commissionTargets: AgentCommissionTarget[];
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const signatureInputRef = useRef<HTMLInputElement>(null);

  const [bankDialogOpen, setBankDialogOpen] = useState(false);
  const [deletingBank, setDeletingBank] = useState<BankAccount | null>(null);
  const [isDeletingBank, setIsDeletingBank] = useState(false);

  const [officeLabel, setOfficeLabel] = useState("");
  const [officeAddress, setOfficeAddress] = useState("");
  const [isAddingOffice, setIsAddingOffice] = useState(false);

  const currentNote = notes[0] ?? null;

  // "Komisyon Ödemeleri" filtreleri — yalnız o tabloyu etkiler; Acente Fişi PDF
  // bağlantısına da aynen geçer (PDF ekranda görüleni basar + filtre notu).
  const [paymentFilters, setPaymentFilters] = useState<CommissionPaymentFilters>({});

  const commissionTotals = salesCommissions.reduce(
    (acc, s) => ({
      sale: acc.sale + s.salePriceEur,
      commission: acc.commission + s.commissionAmountEur,
      paid: acc.paid + s.commissionPaidEur,
      remaining: acc.remaining + s.commissionRemainingEur,
    }),
    { sale: 0, commission: 0, paid: 0, remaining: 0 }
  );

  const form = useForm<AgentCardValues>({
    resolver: zodResolver(agentCardSchema),
    defaultValues: {
      name: agent.name,
      firmName: agent.firmName ?? "",
      phone: agent.phone ?? "",
      email: agent.email ?? "",
      taxNo: agent.taxNo ?? "",
      legalAddress: agent.legalAddress ?? "",
      collectionAuthorizedPerson: agent.collectionAuthorizedPerson ?? "",
      commissionRateNote: agent.commissionRateNote ?? "",
    },
  });

  async function onSubmit(values: AgentCardValues) {
    setIsSaving(true);
    const result = await updateAgentCard(agent.id, values);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Acente bilgileri güncellendi.");
    router.refresh();
  }

  async function handleSignatureChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.set("agentId", agent.id);
    formData.set("file", file);

    setIsUploading(true);
    const result = await uploadAgentSignatureCircular(formData);
    setIsUploading(false);
    if (signatureInputRef.current) signatureInputRef.current.value = "";

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("İmza sirküleri yüklendi.");
    router.refresh();
  }

  async function handleRemoveSignature() {
    const result = await removeAgentSignatureCircular(agent.id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("İmza sirküleri kaldırıldı.");
    router.refresh();
  }

  async function handleAddNote() {
    const content = noteContent.trim();
    if (!content) {
      toast.error("Not içeriği boş olamaz.");
      return;
    }
    setIsAddingNote(true);
    const result = await addAgentNote(agent.id, { content });
    setIsAddingNote(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Not kaydedildi.");
    setNoteContent("");
    router.refresh();
  }

  async function handleAddOffice() {
    if (!officeAddress.trim()) {
      toast.error("Adres boş olamaz.");
      return;
    }
    setIsAddingOffice(true);
    const result = await addAgentOfficeAddress(agent.id, {
      label: officeLabel,
      address: officeAddress,
    });
    setIsAddingOffice(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Ofis adresi eklendi.");
    setOfficeLabel("");
    setOfficeAddress("");
    router.refresh();
  }

  async function handleRemoveOffice(id: string) {
    const result = await deleteAgentOfficeAddress(id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Ofis adresi silindi.");
    router.refresh();
  }

  async function onConfirmDeleteBank() {
    if (!deletingBank) return;
    setIsDeletingBank(true);
    const result = await deleteAgentBankAccount(deletingBank.id);
    setIsDeletingBank(false);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Banka hesabı silindi.");
      setDeletingBank(null);
    }
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <Link
          href="/tanimlar/emlakcilar"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Acenteler
        </Link>
        <PageHeader
          icon={Handshake}
          title={agent.firmName || agent.name}
          description="Acente Kartı — genel bilgiler, banka hesapları, ofis adresleri ve not tarihçesi."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/tanimlar/emlakcilar/${agent.id}/acente-fisi${commissionPaymentFiltersToQuery(paymentFilters)}`}
              >
                <Button variant="outline">
                  <Download className="h-4 w-4" />
                  Acente Fişi PDF İndir
                </Button>
              </a>
              {canPay && (
                <AgentCommissionPaymentDialog agentId={agent.id} targets={commissionTargets} variant="outline" />
              )}
            </div>
          }
        />
      </FadeIn>

      {/* Genel bilgiler */}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="card-surface p-4">
            <h2 className="mb-3 text-sm font-semibold text-foreground">
              Genel Bilgiler
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField
                control={form.control}
                name="firmName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ünvan</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sahibi</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={!canEdit} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="taxNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Vergi No</FormLabel>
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
                name="collectionAuthorizedPerson"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 lg:col-span-1">
                    <FormLabel>Yetkili Personel</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        disabled={!canEdit}
                        placeholder="Tahsilata yetkili acente personeli"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="legalAddress"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 lg:col-span-3">
                    <FormLabel>Yasal Adres</FormLabel>
                    <FormControl>
                      <Textarea {...field} disabled={!canEdit} rows={2} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="commissionRateNote"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 lg:col-span-3">
                    <FormLabel>Komisyon Oranı Notu</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        disabled={!canEdit}
                        rows={2}
                        placeholder="Örn. Konut satışlarında %2, ticari %3."
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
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

      {/* Satışlar ve Komisyonlar */}
      <div className="card-surface p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Landmark className="h-4 w-4" />
          Satışlar ve Komisyonlar
        </h2>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proje</TableHead>
                <TableHead>Daire</TableHead>
                <TableHead>Satış Tarihi</TableHead>
                <TableHead>Güncel Satış Temsilcisi</TableHead>
                <TableHead>Satış Fiyatı</TableHead>
                <TableHead>Toplam Komisyon</TableHead>
                <TableHead>Ödenen Komisyon</TableHead>
                <TableHead>Kalan Komisyon</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salesCommissions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8}>
                    <EmptyState
                      icon={Landmark}
                      title="Bu acenteye ait aktif satış yok"
                      description="Bu acente üzerinden yapılmış bir satış olduğunda burada listelenecek."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {salesCommissions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={s.contractId ? `/sozlesmeler/${s.contractId}` : "/satislar"}
                          className="hover:underline"
                        >
                          {s.projectName}
                        </Link>
                      </TableCell>
                      <TableCell>{s.unitNo}</TableCell>
                      <TableCell>
                        {new Date(s.contractDate).toLocaleDateString("tr-TR")}
                      </TableCell>
                      <TableCell>{s.currentSalesRepNames ?? "—"}</TableCell>
                      {/* Sözleşme birimi + soluk EUR (alt satırda — 8 sütunlu tablo). */}
                      <TableCell>
                        <MoneyWithEur value={s.salePrice} currency={s.currency} eur={s.salePriceEur} stacked />
                      </TableCell>
                      <TableCell>
                        <MoneyWithEur
                          value={s.commissionAmount}
                          currency={s.currency}
                          eur={s.commissionAmountEur}
                          stacked
                        />
                      </TableCell>
                      <TableCell>
                        {/* EUR sözleşmede eski gerçek EUR değeri (manuel kurlu ödemede
                            sözleşme tutarı ondan kuruş farklı olabilir). */}
                        <MoneyWithEur
                          value={s.currency === "EUR" ? s.commissionPaidEur : s.commissionPaid}
                          currency={s.currency}
                          eur={s.commissionPaidEur}
                          stacked
                        />
                      </TableCell>
                      <TableCell>
                        <span
                          className={
                            s.commissionRemaining > 0.01
                              ? "text-warning-text"
                              : "text-success-text"
                          }
                        >
                          <MoneyWithEur
                            value={s.commissionRemaining}
                            currency={s.currency}
                            eur={s.commissionRemainingEur}
                            stacked
                          />
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="border-t-2 font-semibold">
                    <TableCell colSpan={4}>Toplam</TableCell>
                    <TableCell><Money value={commissionTotals.sale} /></TableCell>
                    <TableCell><Money value={commissionTotals.commission} /></TableCell>
                    <TableCell><Money value={commissionTotals.paid} /></TableCell>
                    <TableCell><Money value={commissionTotals.remaining} /></TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <CommissionPaymentsSection
        rows={commissionPayments}
        filters={paymentFilters}
        onFiltersChange={setPaymentFilters}
        canEdit={canPay}
        action={
          canPay ? <AgentCommissionPaymentDialog agentId={agent.id} targets={commissionTargets} /> : undefined
        }
      />

      {/* Banka hesapları */}
      <div className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Landmark className="h-4 w-4" />
            Banka Hesapları
          </h2>
          {canEdit && (
            <Button size="sm" onClick={() => setBankDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Banka Hesabı Ekle
            </Button>
          )}
        </div>

        {bankAccounts.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="Henüz banka hesabı eklenmemiş"
            description={
              canEdit
                ? "\"Banka Hesabı Ekle\" ile acentenin banka hesaplarını ekleyin."
                : "Bu acente için kayıtlı banka hesabı bulunmuyor."
            }
          />
        ) : (
          <div className="space-y-2">
            {bankAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="shrink-0">{acc.currency}</Badge>
                    <span className="break-words text-sm font-medium">{acc.bankNameBranch}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono break-all">IBAN: {acc.iban}</span>
                    {acc.swift && <span className="font-mono break-all">SWIFT: {acc.swift}</span>}
                  </div>
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDeletingBank(acc)}
                    aria-label="Banka hesabını sil"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ofis adresleri */}
      <div className="card-surface p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <MapPin className="h-4 w-4" />
          Ofis Adresleri
        </h2>

        {officeAddresses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Henüz ofis adresi eklenmemiş.
          </p>
        ) : (
          <div className="space-y-2">
            {officeAddresses.map((office) => (
              <div
                key={office.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/20 p-3"
              >
                <div className="min-w-0">
                  {office.label && (
                    <p className="text-sm font-medium">{office.label}</p>
                  )}
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                    {office.address}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => handleRemoveOffice(office.id)}
                    aria-label="Ofis adresini sil"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {canEdit && (
          <div className="mt-3 space-y-2 rounded-lg border border-dashed p-3">
            <Input
              value={officeLabel}
              onChange={(e) => setOfficeLabel(e.target.value)}
              placeholder="Etiket (opsiyonel) — örn. Ana Ofis, İstanbul Şube"
            />
            <Textarea
              value={officeAddress}
              onChange={(e) => setOfficeAddress(e.target.value)}
              placeholder="Ofis / şube adresi"
              rows={2}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddOffice}
              disabled={isAddingOffice}
              loading={isAddingOffice}
            >
              <Plus className="h-4 w-4" />
              {isAddingOffice ? "Ekleniyor..." : "Ofis Adresi Ekle"}
            </Button>
          </div>
        )}
      </div>

      {/* İmza sirküleri */}
      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          İmza Sirküleri
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          {agent.hasSignatureCircular ? (
            signatureUrl ? (
              <a href={signatureUrl} target="_blank" rel="noopener noreferrer">
                <Button type="button" variant="outline">
                  <FileText className="h-4 w-4" />
                  İmza Sirkülerini Görüntüle
                </Button>
              </a>
            ) : (
              <span className="text-sm text-muted-foreground">
                Belge görüntülenemedi (depolama yapılandırması).
              </span>
            )
          ) : (
            <span className="text-sm text-muted-foreground">
              Henüz imza sirküleri eklenmemiş.
            </span>
          )}
          {canEdit && agent.hasSignatureCircular && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemoveSignature}
            >
              <Trash2 className="h-4 w-4" />
              Kaldır
            </Button>
          )}
        </div>
        {canEdit && (
          <div className="mt-3">
            <input
              ref={signatureInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              onChange={handleSignatureChange}
              disabled={isUploading}
              className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, PNG veya JPG — maksimum 10 MB. (Opsiyonel)
            </p>
          </div>
        )}
      </div>

      {/* Acente notları */}
      <div className="card-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Acente Notları
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHistoryOpen(true)}
          >
            <History className="h-4 w-4" />
            Acente Not Tarihçesi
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

      {canEdit && (
        <BankAccountDialog
          open={bankDialogOpen}
          onOpenChange={setBankDialogOpen}
          currencyOptions={currencyOptions}
          onAdd={(values) => addAgentBankAccount(agent.id, values)}
          onSaved={() => router.refresh()}
        />
      )}

      <Dialog open={!!deletingBank} onOpenChange={(open) => !open && setDeletingBank(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Banka Hesabını Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deletingBank?.bankNameBranch}&quot; banka hesabını silmek
            istediğinize emin misiniz?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingBank(null)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirmDeleteBank}
              disabled={isDeletingBank}
              loading={isDeletingBank}
            >
              {isDeletingBank ? "Siliniyor..." : "Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NoteHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} notes={notes} />
    </div>
  );
}
