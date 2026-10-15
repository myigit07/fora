"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import {
  Building,
  Settings2,
  Plus,
  Trash2,
  X,
  Users,
  Landmark,
  ChevronDown,
  ScrollText,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { PageHeader } from "@/components/layout/page-header";
import { CONTRACT_LANGUAGES, CONTRACT_LANGUAGE_LABELS } from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  updateCompanyCard,
  uploadCompanyLogo,
  deleteCompanyBankAccount,
  addCompanyBankAccount,
  uploadContractTemplate,
} from "./actions";
import { CompanyBankAccountDialog } from "@/components/company-bank-account-dialog";
import { formatPhoneForDisplay } from "@/lib/phone";
import { PhoneInput } from "@/components/phone-input";

type BankAccount = {
  id: string;
  currency: string;
  // DEPRECATED legacy combined field — present only on rows created before the
  // 6-field split; new rows use bankName/branchName instead.
  bankNameBranch: string | null;
  bankName: string | null;
  branchName: string | null;
  accountName: string | null;
  bankAddress: string | null;
  iban: string;
  swift: string | null;
};

type CompanyUser = {
  id: string;
  name: string;
  roleLabel: string;
  isActive: boolean;
};

type CompanyCard = {
  name: string;
  logoUrl: string | null;
  address: string | null;
  contactPhones: string[];
  contactEmails: string[];
  salesContactUserIds: string[];
  bankAccounts: BankAccount[];
};

type ContractTemplate = {
  originalFileName: string;
  uploadedByName: string;
  uploadedAt: string;
  downloadUrl: string | null;
};

type TemplateType = "TEKLI" | "TOPLU";

// One (type × language) slot as handed down by page.tsx.
type ContractTemplateSlotData = {
  type: TemplateType;
  language: ContractLanguage;
  template: ContractTemplate | null;
};

// One upload slot for a contract template (reused for all six TEKLI/TOPLU ×
// TR/TR-RU/TR-EN slots so they never diverge). Shows the active template's
// name/date/uploader with a download link, plus a file picker for FINANS to
// replace it.
function ContractTemplateSlot({
  title,
  description,
  template,
  isUploading,
  onFileChange,
  canEdit,
}: {
  title: string;
  description: string;
  template: ContractTemplate | null;
  isUploading: boolean;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  canEdit: boolean;
}) {
    // min-w-0 lets this grid item shrink below its content's min-content — without
    // it the (nowrap) filename's intrinsic width forces the whole slot (and its
    // wrapping helper text) wider than a mobile viewport. Grid analog of the flex
    // min-w-0 gotcha.
  return (
    <div className="min-w-0 rounded-lg border bg-muted/10 p-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="mb-2 mt-0.5 text-xs text-muted-foreground">{description}</p>

      {template ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/20 p-3">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span
                className="min-w-0 flex-1 truncate text-sm font-medium"
                title={template.originalFileName}
              >
                {template.originalFileName}
              </span>
              <Badge variant="success" className="shrink-0">
                Aktif
              </Badge>
            </div>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {format(new Date(template.uploadedAt), "dd MMMM yyyy HH:mm", {
                locale: tr,
              })}{" "}
              • {template.uploadedByName}
            </p>
          </div>
          {template.downloadUrl ? (
            <a
              href={template.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Button type="button" variant="outline" size="sm">
                <FileText className="h-4 w-4" />
                İndir
              </Button>
            </a>
          ) : (
            <span className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground">
              Belge görüntülenemedi (depolama yapılandırması).
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Henüz şablon yüklenmemiş.</p>
      )}

      {canEdit && (
        <div className="mt-3">
          <input
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={onFileChange}
            disabled={isUploading}
            className="block text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:opacity-90"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Yalnızca Word (.docx) — maksimum 10 MB. Yeni şablon yüklerseniz mevcut
            aktif şablonun yerini alır.
          </p>
        </div>
      )}
    </div>
  );
}

// Repeatable single-line string list (İletişim no / E-mail). Edits the array in
// place; empty rows are filtered out on save (server-side too).
function RepeatableInputs({
  label,
  values,
  onChange,
  placeholder,
  type = "text",
  addLabel,
  canEdit,
  formatDisplay,
  renderInput,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  type?: string;
  addLabel: string;
  canEdit: boolean;
  /** Salt-okunur görünümde değerin gösterim biçimi (ör. telefon). */
  formatDisplay?: (value: string) => string;
  /** Satır girişi yerine özel bileşen (ör. PhoneInput); verilmezse düz Input. */
  renderInput?: (value: string, onChange: (next: string) => void) => ReactNode;
}) {
  if (!canEdit) {
    const filled = values.filter((v) => v.trim());
    return (
      <div>
        <p className="mb-1 text-sm font-medium">{label}</p>
        {filled.length ? (
          <ul className="space-y-1 text-sm">
            {filled.map((v, i) => (
              <li key={i}>{formatDisplay ? formatDisplay(v) : v}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">—</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium">{label}</span>
      {values.map((v, i) => (
        <div key={i} className="flex items-center gap-2">
          {renderInput ? (
            <div className="min-w-0 flex-1">
              {renderInput(v, (nv) => {
                const next = [...values];
                next[i] = nv;
                onChange(next);
              })}
            </div>
          ) : (
            <Input
              type={type}
              value={v}
              placeholder={placeholder}
              onChange={(e) => {
                const next = [...values];
                next[i] = e.target.value;
                onChange(next);
              }}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onChange(values.filter((_, j) => j !== i))}
            aria-label="Kaldır"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...values, ""])}
      >
        <Plus className="h-4 w-4" />
        {addLabel}
      </Button>
    </div>
  );
}

// "Firma Yetkilileri" — a dropdown (popover) with a checkbox list of the
// company's existing users. The trigger summarises the current selection; the
// popover stays viewable when read-only (checkboxes disabled) so YONETICI can
// still see who is selected.
function SalesContactSelect({
  users,
  selectedIds,
  onToggle,
  canEdit,
}: {
  users: CompanyUser[];
  selectedIds: string[];
  onToggle: (userId: string, checked: boolean) => void;
  canEdit: boolean;
}) {
  const selected = users.filter((u) => selectedIds.includes(u.id));
  const summary =
    selected.length > 0
      ? selected.map((u) => u.name).join(", ")
      : "Firma yetkilisi seçin";

  return (
    <Popover>
      <PopoverTrigger className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:max-w-md dark:bg-input/30">
        <span
          className={cn(
            "truncate text-left",
            selected.length === 0 && "text-muted-foreground"
          )}
        >
          {summary}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-64 w-72 overflow-y-auto p-1">
        {users.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">
            Seçilebilecek kullanıcı bulunmuyor.
          </p>
        ) : (
          users.map((u) => (
            <label
              key={u.id}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/50"
            >
              <Checkbox
                checked={selectedIds.includes(u.id)}
                disabled={!canEdit}
                onCheckedChange={(value) => onToggle(u.id, value === true)}
              />
              <span>
                {u.name} <span className="text-muted-foreground">({u.roleLabel})</span>
                {!u.isActive && <span className="text-muted-foreground"> — Pasif</span>}
              </span>
            </label>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}

export function FirmaAyarlariClient({
  company,
  users,
  currencyOptions,
  templateSlots,
  canEdit,
}: {
  company: CompanyCard;
  users: CompanyUser[];
  currencyOptions: string[];
  templateSlots: ContractTemplateSlotData[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [logoUrl, setLogoUrl] = useState(company.logoUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // "TEKLI:TR_RU" style key of the slot currently uploading (null when idle).
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  const [name, setName] = useState(company.name);
  const [address, setAddress] = useState(company.address ?? "");
  const [phones, setPhones] = useState<string[]>(company.contactPhones);
  const [emails, setEmails] = useState<string[]>(company.contactEmails);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(
    company.salesContactUserIds
  );

  const [bankDialogOpen, setBankDialogOpen] = useState(false);
  const [deletingBank, setDeletingBank] = useState<BankAccount | null>(null);
  const [isDeletingBank, setIsDeletingBank] = useState(false);

  function toggleUser(userId: string, checked: boolean) {
    setSelectedUserIds((prev) =>
      checked ? [...new Set([...prev, userId])] : prev.filter((id) => id !== userId)
    );
  }

  async function handleSaveCard() {
    setIsSavingCard(true);
    const result = await updateCompanyCard({
      name,
      address,
      contactPhones: phones.map((p) => p.trim()).filter(Boolean),
      contactEmails: emails.map((e) => e.trim()).filter(Boolean),
      salesContactUserIds: selectedUserIds,
    });
    setIsSavingCard(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Firma bilgileri güncellendi.");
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

  async function onConfirmDeleteBank() {
    if (!deletingBank) return;
    setIsDeletingBank(true);
    const result = await deleteCompanyBankAccount(deletingBank.id);
    setIsDeletingBank(false);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Banka hesabı silindi.");
      setDeletingBank(null);
    }
    router.refresh();
  }

  async function handleTemplateChange(
    e: React.ChangeEvent<HTMLInputElement>,
    type: TemplateType,
    language: ContractLanguage
  ) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.set("file", file);
    formData.set("type", type);
    formData.set("language", language);

    setUploadingSlot(`${type}:${language}`);
    const result = await uploadContractTemplate(formData);
    setUploadingSlot(null);
    input.value = "";

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(
      `${type === "TEKLI" ? "Tekli" : "Toplu"} sözleşme şablonu (${CONTRACT_LANGUAGE_LABELS[language]}) yüklendi.`
    );
    router.refresh();
  }

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={Settings2}
          title="Firma Bilgileri"
          description="Firma Kartı — unvan, iletişim bilgileri, firma yetkilileri, banka hesapları ve logo."
        />
      </FadeIn>

      {/* Firma bilgileri */}
      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Firma Bilgileri
        </h2>
        <div className="space-y-5">
          <div className="space-y-2 sm:max-w-md">
            <label className="block text-sm font-medium">Unvan</label>
            {canEdit ? (
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            ) : (
              <p className="text-sm">{name}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium">Adres</label>
            {canEdit ? (
              <Textarea
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                rows={2}
              />
            ) : (
              <p className="text-sm whitespace-pre-wrap">{address || "—"}</p>
            )}
          </div>

          <RepeatableInputs
            label="İletişim No"
            values={phones}
            onChange={setPhones}
            placeholder="Örn. +90 212 000 00 00"
            addLabel="Numara Ekle"
            canEdit={canEdit}
            formatDisplay={formatPhoneForDisplay}
            renderInput={(v, onValue) => <PhoneInput value={v} onChange={onValue} aria-label="İletişim No" />}
          />

          <RepeatableInputs
            label="E-mail"
            values={emails}
            onChange={setEmails}
            placeholder="Örn. info@firma.com"
            type="email"
            addLabel="E-posta Ekle"
            canEdit={canEdit}
          />

          {/* Firma yetkilileri */}
          <div className="space-y-2">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Users className="h-4 w-4 text-muted-foreground" />
              Firma Yetkilileri
            </span>
            <SalesContactSelect
              users={users}
              selectedIds={selectedUserIds}
              onToggle={toggleUser}
              canEdit={canEdit}
            />
            <p className="text-xs text-muted-foreground">
              Bu kullanıcılar, satışlarda &quot;Firma Yetkilisi&quot; olarak
              seçilebilir (mevcut kullanıcılar arasından seçilir).
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="mt-4">
            <Button onClick={handleSaveCard} disabled={isSavingCard} loading={isSavingCard}>
              {isSavingCard ? "Kaydediliyor..." : "Bilgileri Kaydet"}
            </Button>
          </div>
        )}
      </div>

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

        {company.bankAccounts.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="Henüz banka hesabı eklenmemiş"
            description={
              canEdit
                ? "\"Banka Hesabı Ekle\" ile firma banka hesaplarınızı ekleyin."
                : "Bu firma için kayıtlı banka hesabı bulunmuyor."
            }
          />
        ) : (
          <div className="space-y-2">
            {company.bankAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="shrink-0">{acc.currency}</Badge>
                    <span className="break-words text-sm font-medium">
                      {acc.bankName ?? acc.bankNameBranch ?? "—"}
                    </span>
                    {acc.branchName && (
                      <span className="text-sm text-muted-foreground">
                        {acc.branchName}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    {acc.accountName && <span className="break-words">Hesap: {acc.accountName}</span>}
                    <span className="font-mono break-all">IBAN: {acc.iban}</span>
                    {acc.swift && <span className="font-mono break-all">SWIFT: {acc.swift}</span>}
                    {acc.bankAddress && <span className="break-words">Adres: {acc.bankAddress}</span>}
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

      {/* Firma logosu */}
      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Firma Logosu</h2>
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

      {/* Sözleşme şablonları (tekli + toplu) */}
      <div className="card-surface p-4">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileText className="h-4 w-4" />
          Sözleşme Şablonları
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Firmanıza ait Word (.docx) sözleşme şablonlarını her dil için ayrı
          yükleyin. Şablondaki etiketler ({"{alici_ad_soyad}"} gibi) satış/müşteri
          kartı verileriyle otomatik doldurulur; dil, sözleşme oluşturulurken her
          seferinde seçilir. Şablonu yüklenmemiş dil o sırada seçilemez.
        </p>

        <div className="space-y-4">
          {CONTRACT_LANGUAGES.map((language) => (
            <div key={language}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {CONTRACT_LANGUAGE_LABELS[language]}
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {(["TEKLI", "TOPLU"] as const).map((type) => {
                  const slot = templateSlots.find(
                    (s) => s.type === type && s.language === language
                  );
                  return (
                    <ContractTemplateSlot
                      key={type}
                      title={`${type === "TEKLI" ? "Tekli" : "Toplu"} Sözleşme Şablonu`}
                      description={
                        type === "TEKLI"
                          ? "Tek daireli sözleşmede kullanılır."
                          : "Birden fazla daire için tek sözleşmede kullanılır ({#daireler} döngülü)."
                      }
                      template={slot?.template ?? null}
                      isUploading={uploadingSlot === `${type}:${language}`}
                      onFileChange={(e) => handleTemplateChange(e, type, language)}
                      canEdit={canEdit}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Log kayıtları */}
      <div className="card-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ScrollText className="h-4 w-4" />
              Log Kayıtları
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Şirketin işlem ve denetim kayıtlarını görüntüleyin.
            </p>
          </div>
          <Link href="/log-kayitlari">
            <Button variant="outline" size="sm">
              <ScrollText className="h-4 w-4" />
              Log Kayıtlarını Aç
            </Button>
          </Link>
        </div>
      </div>

      {canEdit && (
        <CompanyBankAccountDialog
          open={bankDialogOpen}
          onOpenChange={setBankDialogOpen}
          currencyOptions={currencyOptions}
          onAdd={addCompanyBankAccount}
          onSaved={() => router.refresh()}
        />
      )}

      <Dialog open={!!deletingBank} onOpenChange={(open) => !open && setDeletingBank(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Banka Hesabını Sil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            &quot;{deletingBank?.bankName ?? deletingBank?.bankNameBranch ?? deletingBank?.iban}&quot; banka hesabını silmek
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
    </div>
  );
}
